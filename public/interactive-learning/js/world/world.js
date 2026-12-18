// The 3D "inside the machine" world. It never decides what exists: it reads the
// simulated filesystem + view state (cwd, visited, listed) and reacts to command
// events emitted by the shell. Each command type has its own visual response.

import * as THREE from '../vendor/three-r162.module.min.js';
import { isHidden, fileKind } from '../fs/filesystem.js';
import { pathChain, parentOf } from '../fs/path.js';
import { visibilityOf } from './visibility.js';
import {
  HIDDEN_COLOR, ERROR_COLOR, BG, ease, easeOut, local, colorFor, inFocus, immediateFocus, isHomeAncestor,
  computeLayout, cameraView, travelPoints, ICON, LABEL_Y, iconBackOutline, iconFrontOutline,
} from './layout.js';

function shapeOf(points) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

const v3 = (p) => new THREE.Vector3(p.x, p.y, p.z);
const local3 = (...args) => v3(local(...args));

// Text canvases are not power-of-two sized; skipping mipmaps keeps them sharp
// and stops WebGL 1 devices from shrinking them.
function crispText(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeLabel(text, color, { size = 46, weight = 600, bg = 'rgba(3,10,16,0.72)' } = {}) {
  const pad = 22;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `${weight} ${size}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = size + pad * 1.4;
  c.width = w; c.height = h;
  ctx.font = font;
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(1, 1, w - 2, h - 2, 14); ctx.fill();
  ctx.strokeStyle = color; ctx.globalAlpha = 0.55; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(text, pad, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  crispText(tex);
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  const scale = 0.0105;
  sprite.scale.set(w * scale, h * scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class World {
  constructor(container, { reducedMotion = false } = {}) {
    this.container = container;
    this.reduced = reducedMotion;
    this.speed = reducedMotion ? 0.25 : 1;
    this.tweens = [];
    this.objects = new Map(); // path -> { group, mats[], kind, state, node, pos, heading, ... }
    this.disposables = new Set();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(BG, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(BG, 0.02);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
    this.camTarget = new THREE.Vector3();

    this.shared = {
      glow: radialTexture(),
      hexGeo: new THREE.CylinderGeometry(3.4, 3.6, 0.32, 6, 1),
      ringGeo: new THREE.RingGeometry(2.6, 3.05, 6, 1),
      torusGeo: new THREE.TorusGeometry(2.1, 0.07, 10, 72),
      discGeo: new THREE.CircleGeometry(2.03, 48),
      pillarGeo: new THREE.BoxGeometry(0.16, 4.6, 0.16),
      lintelGeo: new THREE.BoxGeometry(5.2, 0.16, 0.16),
      iconBackGeo: new THREE.ExtrudeGeometry(shapeOf(iconBackOutline()), { depth: 0.05, bevelEnabled: false }),
      iconFrontGeo: new THREE.ExtrudeGeometry(shapeOf(iconFrontOutline()), { depth: 0.05, bevelEnabled: false }),
      docGeo: new THREE.BoxGeometry(1.2, 1.5, 0.06),
      lineGeo: new THREE.PlaneGeometry(0.8, 0.07),
      cubeGeo: new THREE.BoxGeometry(1, 1, 1),
      bandGeo: new THREE.BoxGeometry(1.06, 0.12, 1.06),
    };
    this.shared.hexEdges = new THREE.EdgesGeometry(this.shared.hexGeo);
    this.shared.iconBackEdges = new THREE.EdgesGeometry(this.shared.iconBackGeo, 20);
    this.shared.iconFrontEdges = new THREE.EdgesGeometry(this.shared.iconFrontGeo, 20);
    this.shared.docEdges = new THREE.EdgesGeometry(this.shared.docGeo);
    this.shared.cubeEdges = new THREE.EdgesGeometry(this.shared.cubeGeo);

    this.buildEnvironment();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    // scrolling a long hologram (wheel on desktop, drag on touch)
    this.onHoloWheel = (e) => { if (this.holoState?.scrollable) { if (this.scrollHologram(e.deltaY > 0 ? 1 : -1)) e.preventDefault(); } };
    this.onHoloDown = (e) => { if (this.holoState?.scrollable) { this._holoDrag = { y: e.clientY, off: this.holoState.offset }; this._holoMoved = false; } };
    this.onHoloDrag = (e) => { const d = this._holoDrag, s = this.holoState; if (!d || !s) return; const next = Math.max(0, Math.min(s.lines.length - s.visibleLines, Math.round(d.off - (e.clientY - d.y) / 26))); if (next !== s.offset) { s.offset = next; this._holoMoved = true; this.drawHologram(); } };
    this.onHoloUp = () => { this._holoDrag = null; };
    this.renderer.domElement.addEventListener('wheel', this.onHoloWheel, { passive: false });
    this.renderer.domElement.addEventListener('pointerdown', this.onHoloDown);
    window.addEventListener('pointermove', this.onHoloDrag);
    window.addEventListener('pointerup', this.onHoloUp);
    this.resize();
    this.clock = new THREE.Clock();
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  // ------------------------------------------------------------------ setup
  buildEnvironment() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#4d8fb0', '#020407', 0.9));
    const key = new THREE.DirectionalLight('#bff8ff', 1.1);
    key.position.set(10, 22, 14);
    s.add(key);
    this.ambient = new THREE.AmbientLight('#0f2a2a', 0.6);
    s.add(this.ambient);

    const grid = new THREE.GridHelper(420, 140, '#0f5a4a', '#0a2a33');
    grid.material.transparent = true;
    grid.material.opacity = 0.22;
    grid.position.y = -0.2;
    s.add(grid);
    this.grid = grid;

    // particles: one draw call
    const count = this.reduced ? 350 : 800;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 220;
      pos[i * 3 + 1] = Math.random() * 40 + 1;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 220 - 10;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({
      color: '#7fe9ff', size: 0.16, map: this.shared.glow, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    s.add(this.particles);

    // data streams: thin vertical beams sharing one scrolling texture
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const ctx = c.getContext('2d');
    for (let y = 0; y < 256; y += 32) {
      const g = ctx.createLinearGradient(0, y, 0, y + 32);
      g.addColorStop(0, 'rgba(0,245,160,0)'); g.addColorStop(0.8, 'rgba(0,245,160,0.9)'); g.addColorStop(1, 'rgba(0,245,160,0)');
      ctx.fillStyle = g; ctx.fillRect(0, y, 4, 32);
    }
    this.streamTex = new THREE.CanvasTexture(c);
    this.streamTex.wrapT = THREE.RepeatWrapping;
    this.streamTex.repeat.set(1, 4);
    const sm = new THREE.MeshBasicMaterial({ map: this.streamTex, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const sg = new THREE.CylinderGeometry(0.035, 0.035, 46, 6, 1, true);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(sg, sm);
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const r = 45 + Math.random() * 40;
      m.position.set(Math.cos(a) * r, 22, Math.sin(a) * r - 10);
      s.add(m);
    }

    this.trailGroup = new THREE.Group();
    s.add(this.trailGroup);
    this.worldGroup = new THREE.Group();
    s.add(this.worldGroup);
    this.fxGroup = new THREE.Group();
    s.add(this.fxGroup);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Narrow screens: pull back so the surroundings stay in view.
    this.viewScale = Math.min(2.1, Math.max(1, 1.45 / this.camera.aspect));
    this.camera.fov = this.camera.aspect < 0.8 ? 68 : 55;
    this.applyInsets();
    if (this.view && !this.cameraBusy) this.placeCamera(this.view.cwd, true);
  }

  /** Keep the interesting part of the world clear of the lesson card and terminal. */
  setInsets(insets) { this.insets = insets; this.applyInsets(); }

  applyInsets() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const { left = 0, top = 0, bottom = 0 } = this.insets || {};
    this.camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ build
  /** Load a machine (filesystem) and the initial view state. */
  load(machine, view) {
    this.clearWorld();
    this.machine = machine;
    this.view = view;
    this.layout();
    for (const node of machine.fs.all()) this.buildObject(node);
    this.applyVisibility(view, { animate: false });
    this.rebuildTrail(view.cwd);
    this.placeCamera(view.cwd, true);
    this.setAmbience(0);
  }

  clearWorld() {
    this.tweens.length = 0;
    this.closeHologram(true);
    for (const g of [this.worldGroup, this.trailGroup, this.fxGroup]) {
      for (const child of [...g.children]) { g.remove(child); this.disposeTree(child); }
    }
    this.objects.clear();
  }

  disposeTree(obj) {
    obj.traverse((o) => {
      if (o.geometry && !Object.values(this.shared).includes(o.geometry)) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.map && m.map !== this.shared.glow && m.map !== this.streamTex) m.map.dispose();
        m.dispose();
      }
    });
  }

  layout() {
    this.layoutInfo = new Map();
    for (const [path, info] of computeLayout(this.machine, { fileLift: this.fileLift || 0 })) this.layoutInfo.set(path, { ...info, pos: v3(info.pos) });
  }

  /** unzip added nodes: re-run the layout, glide moved objects, build the new ones. */
  grow(view) {
    this.layout();
    for (const node of this.machine.fs.all()) {
      const info = this.layoutInfo.get(node.path);
      const rec = this.objects.get(node.path);
      if (!rec) { this.buildObject(node); continue; }
      const from = rec.group.position.clone();
      rec.pos = info.pos; rec.heading = info.heading;
      rec.group.rotation.y = -info.heading;
      if (from.distanceTo(info.pos) > 0.01) this.tween(900, (k) => rec.group.position.lerpVectors(from, info.pos, ease(k)), 0, () => rec.group.position.copy(info.pos));
    }
    this.rebuildTrail(view.cwd);
  }

  /** Files/directories were created, removed, copied or moved: show it happening. */
  applyChanges(change, view) {
    const oldPos = new Map();
    for (const r of change.removed) { const rec = this.objects.get(r.path); if (rec) oldPos.set(r.path, rec.group.position.clone()); }
    for (const c of change.created) { const src = c.from && this.objects.get(c.from); if (src) oldPos.set(c.from, src.group.position.clone()); }
    for (const r of change.removed) {
      const rec = this.objects.get(r.path);
      if (!rec) continue;
      this.objects.delete(r.path);
      const g = rec.group;
      if (r.moved || rec.state !== 'shown') { this.worldGroup.remove(g); this.disposeTree(g); continue; }
      // deleted: an orange flash, then it shrinks away
      this.ringPulse(g.position, '#ff8a5c', { radius: 5, dur: 800, width: 0.3 });
      const s0 = g.scale.x; const lv = rec.level;
      this.tween(700, (k) => { this.setLevel(rec, lv * (1 - k)); g.scale.setScalar(s0 * (1 - 0.7 * k)); }, 0, () => { this.worldGroup.remove(g); this.disposeTree(g); });
    }
    this.grow(view);
    for (const c of change.created) {
      const rec = this.objects.get(c.path);
      if (!rec) continue;
      const start = c.from && oldPos.get(c.from);
      if (start) {
        // copied or moved: it travels from where the original was
        rec.noMaterialize = true;
        const end = rec.pos.clone();
        rec.group.position.copy(start);
        rec.flying = true;
        this.tween(950, (k) => rec.group.position.lerpVectors(start, end, ease(k)), 0, () => { rec.group.position.copy(end); rec.flying = false; });
      } else {
        this.ringPulse(rec.pos, '#00f5a0', { radius: 4, dur: 800, width: 0.3 });
      }
    }
    for (const m of change.modified) this.flashRecord(this.objects.get(m), '#ffffff', 700);
    this.applyVisibility(view, { animate: true });
  }

  buildObject(node) {
    const info = this.layoutInfo.get(node.path);
    const color = colorFor(node);
    const group = new THREE.Group();
    group.position.copy(info.pos);
    group.rotation.y = -info.heading;
    const mats = [];
    const track = (m, base) => { m.userData.base = base; m.transparent = true; mats.push(m); return m; };
    const rec = { node, group, mats, color, pos: info.pos, heading: info.heading, state: 'none', level: 0 };

    if (node.type === 'dir') {
      const isAncestor = isHomeAncestor(this.machine, node.path);
      const scale = isAncestor ? 0.62 : 1;
      group.scale.setScalar(scale);
      const base = new THREE.Mesh(this.shared.hexGeo, track(new THREE.MeshStandardMaterial({ color: '#0a1822', metalness: 0.55, roughness: 0.35, emissive: color, emissiveIntensity: 0.05 }), 0.92));
      base.position.y = 0;
      group.add(base);
      const edges = new THREE.LineSegments(this.shared.hexEdges, track(new THREE.LineBasicMaterial({ color }), 0.9));
      group.add(edges);
      const ring = new THREE.Mesh(this.shared.ringGeo, track(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), 0.32));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.18;
      group.add(ring);
      rec.ring = ring;
      // portal arch at the back edge, facing the parent
      const arch = new THREE.Group();
      arch.position.set(0, 2.75, 2.5);
      const torus = new THREE.Mesh(this.shared.torusGeo, track(new THREE.MeshBasicMaterial({ color }), 0.95));
      arch.add(torus);
      const disc = new THREE.Mesh(this.shared.discGeo, track(new THREE.MeshBasicMaterial({ color, map: this.shared.glow, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), 0.16));
      arch.add(disc);
      for (const x of [-2.6, 2.6]) {
        const p = new THREE.Mesh(this.shared.pillarGeo, track(new THREE.MeshStandardMaterial({ color: '#0d2230', emissive: color, emissiveIntensity: 0.35 }), 0.95));
        p.position.set(x, -0.45, 0);
        arch.add(p);
      }
      const lintel = new THREE.Mesh(this.shared.lintelGeo, track(new THREE.MeshStandardMaterial({ color: '#0d2230', emissive: color, emissiveIntensity: 0.5 }), 0.95));
      lintel.position.set(0, 1.85, 0);
      arch.add(lintel);
      group.add(arch);
      // folder icon on top of the portal, so it reads as a folder
      const icon = new THREE.Group();
      icon.position.set(0, ICON.y - arch.position.y, ICON.z - arch.position.z);
      icon.add(new THREE.Mesh(this.shared.iconBackGeo, track(new THREE.MeshStandardMaterial({ color: '#0c2230', emissive: color, emissiveIntensity: 0.3, side: THREE.DoubleSide }), 0.9)));
      icon.add(new THREE.LineSegments(this.shared.iconBackEdges, track(new THREE.LineBasicMaterial({ color }), 0.95)));
      const pocket = new THREE.Group();
      pocket.position.z = ICON.frontZ;
      pocket.add(new THREE.Mesh(this.shared.iconFrontGeo, track(new THREE.MeshStandardMaterial({ color: '#123544', emissive: color, emissiveIntensity: 0.65, side: THREE.DoubleSide }), 0.92)));
      pocket.add(new THREE.LineSegments(this.shared.iconFrontEdges, track(new THREE.LineBasicMaterial({ color: '#eafff8' }), 0.7)));
      icon.add(pocket);
      arch.add(icon);
      rec.torus = torus; rec.disc = disc; rec.arch = arch; rec.icon = icon; rec.iconY = icon.position.y;
      const name = node.path === '/' ? '/' : `${node.name}/`;
      const label = makeLabel(name, color, { size: isAncestor ? 40 : 48 });
      label.position.set(0, LABEL_Y, 2.5);
      track(label.material, 1);
      group.add(label);
      rec.label = label;
    } else {
      const kind = fileKind(node.name);
      const body = new THREE.Group();
      if (kind === 'archive') {
        body.add(new THREE.Mesh(this.shared.cubeGeo, track(new THREE.MeshStandardMaterial({ color: '#1d1608', emissive: color, emissiveIntensity: 0.18, metalness: 0.4, roughness: 0.4 }), 0.92)));
        body.add(new THREE.LineSegments(this.shared.cubeEdges, track(new THREE.LineBasicMaterial({ color }), 0.95)));
        for (const y of [-0.22, 0.22]) {
          const band = new THREE.Mesh(this.shared.bandGeo, track(new THREE.MeshBasicMaterial({ color }), 0.55));
          band.position.y = y;
          body.add(band);
        }
        body.rotation.y = 0.6;
      } else {
        body.add(new THREE.Mesh(this.shared.docGeo, track(new THREE.MeshStandardMaterial({ color: '#0b2029', emissive: color, emissiveIntensity: 0.12, metalness: 0.3, roughness: 0.25 }), 0.82)));
        body.add(new THREE.LineSegments(this.shared.docEdges, track(new THREE.LineBasicMaterial({ color }), 0.95)));
        for (let i = 0; i < 5; i++) {
          const l = new THREE.Mesh(this.shared.lineGeo, track(new THREE.MeshBasicMaterial({ color, depthWrite: false }), 0.6));
          l.scale.x = i === 4 ? 0.55 : 0.75 + ((i * 37) % 25) / 100;
          l.position.set(-0.4 + (l.scale.x * 0.8) / 2, 0.5 - i * 0.22, 0.035);
          body.add(l);
        }
      }
      group.add(body);
      rec.body = body;
      const label = makeLabel(node.name, color, { size: 38 });
      label.position.set(0, -1.25, 0);
      track(label.material, 1);
      group.add(label);
      rec.label = label;
      rec.phase = Math.random() * Math.PI * 2;
    }
    group.visible = false;
    this.worldGroup.add(group);
    this.objects.set(node.path, rec);
  }

  // ------------------------------------------------------------- visibility
  setLevel(rec, level) {
    rec.level = level;
    rec.group.visible = level > 0.001;
    for (const m of rec.mats) m.opacity = m.userData.base * level;
  }

  applyVisibility(view, { animate = true, reveal = null, keepArch = null } = {}) {
    let i = 0;
    for (const rec of this.objects.values()) {
      const next = visibilityOf(rec.node, view, this.machine.home);
      const cur = rec.state;
      rec.state = next;
      const isCurrent = rec.node.path === view.cwd;
      if (rec.node.type === 'dir') { rec.label.visible = !isCurrent; rec.arch.visible = !isCurrent || rec.node.path === keepArch; }
      const near = inFocus(rec.node.path, view.cwd);
      // Only the current directory's own contents (and the breadcrumb to it) show
      // clearly. Other discovered places recede: far folders stay as faint
      // landmarks, their files drop away entirely, so the view never clutters.
      const here = immediateFocus(rec.node.path, view.cwd);
      const to = next === 'shown'
        ? (here ? 1 : rec.node.type === 'dir' ? 0.12 : 0)
        : next === 'ghost' ? (near ? 0.09 : 0.04) : 0;
      rec.target = to;
      if (!animate) { this.setLevel(rec, to); continue; }
      if (next === 'shown' && (cur === 'none' || cur === 'ghost') && !rec.noMaterialize && to > 0.01) {
        const hidden = reveal === 'hidden' && isHidden(rec.node.name);
        this.materialize(rec, (i++) * 120, hidden, to);
      } else if (Math.abs(rec.level - to) > 0.005) {
        this.fadeTo(rec, to, 700);
      }
    }
  }

  fadeArch(rec) {
    const mats = [];
    rec.arch.traverse((o) => o.material && mats.push(o.material));
    this.tween(450, (k) => mats.forEach((m) => { m.opacity = m.userData.base * rec.level * (1 - k); }), 0, () => {
      rec.arch.visible = false;
      mats.forEach((m) => { m.opacity = m.userData.base * rec.level; });
    });
  }

  fadeTo(rec, to, dur) {
    const from = rec.level;
    this.tween(dur, (k) => this.setLevel(rec, from + (to - from) * k));
  }

  materialize(rec, delay, flicker, to = 1) {
    const g = rec.group;
    const baseY = rec.pos.y;
    const from = rec.level;
    const drop = rec.node.type === 'file' && this.fileRise ? this.fileRise : 1.4;
    this.tween(flicker ? 1300 : rec.node.type === 'file' && this.fileRise ? 1200 : 800, (k) => {
      let lv = from + (to - from) * easeOut(k);
      if (flicker && k < 0.75) lv *= (Math.sin(k * 60) > 0.2 ? 0.9 : 0.25) * k + 0.05;
      this.setLevel(rec, lv);
      g.scale.setScalar((rec.node.type === 'dir' ? this.dirScale(rec) : 1) * (0.55 + 0.45 * easeOut(k)));
      g.position.y = baseY - drop * (1 - easeOut(k));
    }, delay, () => { g.position.y = baseY; g.scale.setScalar(rec.node.type === 'dir' ? this.dirScale(rec) : 1); });
  }

  dirScale(rec) { return isHomeAncestor(this.machine, rec.node.path) ? 0.62 : 1; }

  // ----------------------------------------------------------------- trail
  rebuildTrail(cwd) {
    for (const c of [...this.trailGroup.children]) { this.trailGroup.remove(c); this.disposeTree(c); }
    const chain = pathChain(cwd);
    const pts = chain.map((p) => {
      const info = this.layoutInfo.get(p);
      return info.pos.clone().setY(0.26);
    });
    if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(0, 0, 0.01)));
    // Lead in from just past each portal so the trail reads as a path you walked.
    this.trailCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const geo = new THREE.TubeGeometry(this.trailCurve, Math.max(24, pts.length * 28), 0.11, 8, false);
    this.trailMat = new THREE.MeshBasicMaterial({ color: '#00f5a0', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    this.trailGroup.add(new THREE.Mesh(geo, this.trailMat));
    this.trailStops = [];
    chain.forEach((p, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.shared.glow, color: i === chain.length - 1 ? '#baffe6' : '#00f5a0', transparent: true, opacity: i === chain.length - 1 ? 0.95 : 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.position.copy(pts[i]).setY(0.5);
      s.scale.setScalar(i === chain.length - 1 ? 1.7 : 1.4);
      if (i === chain.length - 1) s.material.opacity = 0.7;
      this.trailGroup.add(s);
      this.trailStops.push(s);
    });
    // "you are here" ring around the current platform
    const here = new THREE.Mesh(new THREE.RingGeometry(3.7, 3.95, 64), new THREE.MeshBasicMaterial({ color: '#baffe6', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    here.rotation.x = -Math.PI / 2;
    here.position.copy(this.layoutInfo.get(cwd).pos).setY(0.22);
    this.trailGroup.add(here);
    this.hereRing = here;
  }

  runTrailPulse(color = '#ffffff', dur = 1400) {
    if (!this.trailCurve) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.shared.glow, color, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(2.2);
    this.fxGroup.add(s);
    this.tween(dur, (k) => { s.position.copy(this.trailCurve.getPointAt(ease(k))).setY(0.6); s.material.opacity = k > 0.85 ? (1 - k) / 0.15 : 1; },
      0, () => this.dropFx(s));
    const m = this.trailMat;
    this.tween(dur + 600, (k) => { m.opacity = 0.5 + 0.45 * Math.sin(Math.PI * k); });
  }

  // ---------------------------------------------------------------- camera
  viewFor(path) {
    const v = cameraView(this.machine, this.layoutInfo, path, this.viewScale || 1, this.fileLift || 0);
    return { pos: v3(v.pos), target: v3(v.target) };
  }

  placeCamera(path, instant) {
    const v = this.viewFor(path);
    if (instant) {
      this.camera.position.copy(v.pos);
      this.camTarget.copy(v.target);
      this.camera.lookAt(this.camTarget);
      this.restPos = v.pos.clone();
    }
    return v;
  }

  travel(from, to, direction) {
    const start = this.camera.position.clone();
    const startT = this.camTarget.clone();
    const end = this.viewFor(to);
    const pts = travelPoints(this.layoutInfo, from, to, direction, start, end.pos).map(v3);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const dur = (direction === 'jump' ? 2300 : 1900) * this.speed;
    this.cameraBusy = true;
    return new Promise((resolve) => {
      if (this.reduced) {
        // reduced motion: a short fade-through instead of a flight
        this.container.classList.add('fade-cut');
        setTimeout(() => {
          this.camera.position.copy(end.pos); this.camTarget.copy(end.target);
          this.restPos = end.pos.clone(); this.cameraBusy = false;
          this.container.classList.remove('fade-cut'); resolve();
        }, 180);
        return;
      }
      this.tween(dur, (k) => {
        const e = ease(k);
        this.camera.position.copy(curve.getPointAt(e));
        this.camTarget.lerpVectors(startT, end.target, ease(Math.min(1, k * 1.15)));
      }, 0, () => { this.restPos = end.pos.clone(); this.cameraBusy = false; resolve(); });
    });
  }

  // ----------------------------------------------------------------- effects
  tween(dur, update, delay = 0, done) {
    const t = { start: performance.now() + delay * this.speed, dur: Math.max(1, dur * this.speed), update, done };
    this.tweens.push(t);
    return t;
  }

  dropFx(obj) { this.fxGroup.remove(obj); this.disposeTree(obj); }

  ringPulse(center, color, { radius = 26, dur = 1400, y = 0.3, width = 0.35, segments = 64 } = {}) {
    const geo = new THREE.RingGeometry(1 - width / 2, 1 + width / 2, segments);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(center).setY(y);
    this.fxGroup.add(ring);
    this.tween(dur, (k) => { const r = 0.5 + radius * easeOut(k); ring.scale.set(r, r, 1); mat.opacity = 0.9 * (1 - k); }, 0, () => this.dropFx(ring));
  }

  flashRecord(rec, color, dur = 900) {
    if (!rec) return;
    const mats = rec.mats.filter((m) => m.color);
    const originals = mats.map((m) => m.color.clone());
    const target = new THREE.Color(color);
    this.tween(dur, (k) => {
      const w = Math.sin(Math.PI * k);
      mats.forEach((m, i) => m.color.copy(originals[i]).lerp(target, w * 0.85));
    }, 0, () => mats.forEach((m, i) => m.color.copy(originals[i])));
  }

  shake(rec, dur = 520) {
    if (!rec) return;
    const base = rec.group.position.clone();
    this.tween(dur, (k) => { rec.group.position.x = base.x + Math.sin(k * 40) * 0.22 * (1 - k); }, 0, () => rec.group.position.copy(base));
  }

  cssPulse(cls, ms) {
    this.container.classList.remove(cls);
    void this.container.offsetWidth;
    this.container.classList.add(cls);
    clearTimeout(this['t_' + cls]);
    this['t_' + cls] = setTimeout(() => this.container.classList.remove(cls), ms);
  }

  floatBanner(text, at, color = '#baffe6', ms = 5200) {
    if (this.banner) { this.dropFx(this.banner); this.banner = null; }
    const s = makeLabel(text, color, { size: 64, weight: 700, bg: 'rgba(2,12,10,0.8)' });
    s.position.copy(at);
    s.material.opacity = 0;
    this.fxGroup.add(s);
    this.banner = s;
    const sx = s.scale.x, sy = s.scale.y;
    this.tween(ms, (k) => {
      s.material.opacity = k < 0.12 ? k / 0.12 : k > 0.85 ? (1 - k) / 0.15 : 1;
      const grow = 0.85 + 0.15 * easeOut(Math.min(1, k * 6));
      s.scale.set(sx * grow, sy * grow, 1);
    }, 0, () => { if (this.banner === s) { this.dropFx(s); this.banner = null; } });
  }

  errorGhost(at, heading, kind = 'dir') {
    const group = new THREE.Group();
    group.position.copy(at);
    group.rotation.y = -heading;
    const mat = new THREE.LineBasicMaterial({ color: ERROR_COLOR, transparent: true, opacity: 0.9 });
    const geo = kind === 'dir' ? this.shared.hexEdges : this.shared.docEdges;
    const a = new THREE.LineSegments(geo, mat);
    group.add(a);
    if (kind === 'dir') {
      const t = new THREE.Mesh(this.shared.torusGeo, new THREE.MeshBasicMaterial({ color: ERROR_COLOR, transparent: true, opacity: 0.7, wireframe: true }));
      t.position.set(0, 2.75, 2.5);
      group.add(t);
    }
    this.fxGroup.add(group);
    this.tween(1500, (k) => {
      const glitch = Math.sin(k * 90) > 0.3 ? 1 : 0.3;
      group.traverse((o) => { if (o.material) o.material.opacity = 0.85 * (1 - k) * glitch; });
      group.scale.set(1 + Math.sin(k * 70) * 0.06, 1 - 0.4 * k, 1 + Math.cos(k * 50) * 0.06);
      group.position.x = at.x + (Math.random() - 0.5) * 0.25 * (1 - k);
    }, 0, () => this.dropFx(group));
  }

  // ---------------------------------------------------------------- hologram
  openHologram(path, content, tag = 'cat', opts = {}) {
    this.closeHologram(true);
    const rec = this.objects.get(path);
    const color = rec?.color || '#c9fff0';
    const name = opts.name || path.split('/').pop();
    const image = opts.image || null;
    const W = 1024, lh = 52, pad = 56, head = 86;
    // wrap text (unless this is a photo)
    const lines = [];
    if (!image) {
      for (const raw of String(content ?? '').split('\n')) {
        if (raw.length <= 46) { lines.push(raw); continue; }
        let rest = raw;
        while (rest.length > 46) { const cut = rest.lastIndexOf(' ', 46) > 10 ? rest.lastIndexOf(' ', 46) : 46; lines.push(rest.slice(0, cut)); rest = rest.slice(cut).trimStart(); }
        lines.push(rest);
      }
    }
    const maxVisible = 13;                 // scroll past this many lines
    const scrollable = !image && lines.length > maxVisible;
    const visibleLines = image ? 0 : Math.min(lines.length, maxVisible);
    const bodyH = image ? Math.round(W * 0.62) : (pad + visibleLines * lh + pad * 0.6);
    const H = head + bodyH;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    crispText(tex);
    const width = 5.4;
    const height = width * (H / W);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, fog: false }));
    mesh.renderOrder = 20;
    const dir = new THREE.Vector3().subVectors(this.camTarget, this.camera.position).normalize();
    const pos = this.camera.position.clone().addScaledVector(dir, 6.6);
    pos.y += 0.35;
    mesh.position.copy(pos);
    mesh.lookAt(this.camera.position);
    this.fxGroup.add(mesh);
    this.holo = mesh;
    this.holoState = { ctx, tex, W, H, lh, pad, head, color, name, tag, lines, image, visibleLines, scrollable, offset: 0 };
    this.drawHologram();
    // the file object flies toward the hologram, then the document unfolds
    if (rec) {
      const start = rec.group.position.clone();
      const mid = start.clone().lerp(pos, 0.7);
      rec.flying = true;
      this.tween(650, (k) => { rec.group.position.lerpVectors(start, mid, ease(k)); rec.group.rotation.y = -rec.heading + k * Math.PI * 2; }, 0, () => {
        this.tween(500, (k) => this.setLevel(rec, 1 - k * 0.85));
      });
      this.holoReturn = () => { rec.group.position.copy(start); rec.group.rotation.y = -rec.heading; rec.flying = false; this.setLevel(rec, rec.target ?? 1); };
    }
    this.tween(700, (k) => { const e = easeOut(k); mesh.scale.set(0.6 + 0.4 * e, 0.05 + 0.95 * e, 1); mesh.material.opacity = Math.min(1, k * 1.6); }, rec ? 420 : 0);
  }

  drawHologram() {
    const s = this.holoState; if (!s) return;
    const { ctx, W, H, head, pad, color, name, tag } = s;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(4,16,20,0.9)';
    ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, 26); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha = 0.8; ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(2, 2, W - 4, head);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = color; ctx.fillText(`${s.image ? '▦' : '▤'} ${name}`, pad * 0.7, 54);
    ctx.fillStyle = 'rgba(201,255,240,0.5)'; ctx.textAlign = 'right'; ctx.fillText(tag, W - pad * 0.7, 54); ctx.textAlign = 'left';
    if (s.image) this.drawHoloImage(s);
    else this.drawHoloText(s);
    s.tex.needsUpdate = true;
  }

  drawHoloText(s) {
    const { ctx, W, H, lh, pad, head } = s;
    const start = s.offset, end = Math.min(s.lines.length, start + s.visibleLines);
    ctx.font = '400 34px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#eafff8';
    for (let i = start; i < end; i++) ctx.fillText(s.lines[i], pad, head + pad + (i - start) * lh);
    if (s.scrollable) {
      const tX = W - 24, tY = head + 16, tH = (H - head) - 46;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.roundRect(tX, tY, 8, tH, 4); ctx.fill();
      const maxOff = s.lines.length - s.visibleLines;
      const thumbH = Math.max(30, tH * (s.visibleLines / s.lines.length));
      const thumbY = tY + (tH - thumbH) * (maxOff ? s.offset / maxOff : 0);
      ctx.globalAlpha = 0.7; ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.roundRect(tX, thumbY, 8, thumbH, 4); ctx.fill(); ctx.globalAlpha = 1;
      ctx.font = '400 20px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(201,255,240,0.45)'; ctx.textAlign = 'right';
      ctx.fillText('scroll ↕', W - pad * 0.7, H - 18); ctx.textAlign = 'left';
    }
  }

  drawHoloImage(s) {
    const img = s.image;
    const { ctx, W, H, head } = s;
    const x0 = 22, y0 = head + 14, w = W - 44, h = H - head - 28;
    const tone = img.tone || ['#2a5b7a', '#0d2136'];
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 18); ctx.clip();
    const g = ctx.createLinearGradient(x0, y0, x0, y0 + h);
    g.addColorStop(0, tone[0]); g.addColorStop(1, tone[1]);
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '200px serif';
    ctx.fillText(img.subject || '🖼️', x0 + w / 2, y0 + h * 0.4);
    if (img.banner) {
      const by = y0 + h * 0.64;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x0, by - 36, w, 58);
      ctx.textBaseline = 'middle';
      ctx.font = '600 30px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(img.banner, x0 + w / 2, by - 7);
    }
    if (img.caption) {
      ctx.textBaseline = 'alphabetic';
      ctx.font = '400 28px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(img.caption, x0 + w / 2, y0 + h - 26);
    }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  draggedHologram() { const m = this._holoMoved; this._holoMoved = false; return m; }

  scrollHologram(dir) {
    const s = this.holoState;
    if (!this.holo || !s || !s.scrollable) return false;
    const maxOff = s.lines.length - s.visibleLines;
    const next = Math.max(0, Math.min(maxOff, s.offset + dir));
    if (next === s.offset) return false;
    s.offset = next; this.drawHologram(); return true;
  }

  closeHologram(instant = false) {
    const m = this.holo;
    if (!m) { this.holoState = null; return; }
    this.holo = null; this.holoState = null; this._holoDrag = null;
    const ret = this.holoReturn; this.holoReturn = null;
    if (instant) { this.dropFx(m); ret?.(); return; }
    this.tween(260, (k) => { m.material.opacity = 1 - k; m.scale.y = 1 - 0.9 * k; }, 0, () => { this.dropFx(m); ret?.(); });
  }

  get hologramOpen() { return !!this.holo; }

  setAmbience(level) {
    // 0 = normal, 1 = the "machine wakes up" finale
    this.ambient.intensity = 0.6 + level * 1.4;
    this.scene.fog.density = 0.02 - level * 0.009;
    this.particles.material.opacity = 0.55 + level * 0.35;
    this.grid.material.opacity = 0.22 + level * 0.2;
  }

  // ------------------------------------------------------------ react to events
  /** React to a shell event. `view` is the already-updated shared state. */
  async react(event, view) {
    this.view = view;
    const cwdRec = this.objects.get(view.cwd);
    const here = this.layoutInfo.get(view.cwd).pos;
    if (event.type !== 'noop' && event.type !== 'clear') this.closeHologram();
    if (event.fsChange && event.type !== 'unzip') this.applyChanges(event.fsChange, view);

    switch (event.type) {
      case 'gpg-encrypt': {
        const rec = this.objects.get(event.out);
        if (rec) { this.flashRecord(rec, '#ffc45c', 1200); this.ringPulse(rec.pos, '#ffc45c', { radius: 8, dur: 1200, width: 0.3, segments: 6 }); }
        this.floatBanner('🔒 encrypted', (rec ? rec.pos : here).clone().add(new THREE.Vector3(0, 2.4, 0)), '#ffd98a', 2600);
        break;
      }
      case 'gpg-decrypt': {
        // the decrypted text unfolds as a hologram
        this.ringPulse(here, '#ffc45c', { radius: 8, dur: 1000, width: 0.2 });
        if (event.content != null && !event.out) this.openHologram(event.path, event.content, 'gpg -d');
        else if (!event.out) this.flashRecord(this.objects.get(event.path), '#ffc45c', 900);
        break;
      }
      case 'image': {
        // an image opened with `display` shows as a holographic photo
        this.ringPulse(here, '#ff9ad2', { radius: 9, dur: 1000, width: 0.18 });
        this.openHologram(event.path, null, 'display', { image: event.image, name: event.name });
        break;
      }
      case 'man': break; // the manual page lives entirely in the GUI panel
      case 'grep': case 'find': case 'head': case 'tail': case 'wc': case 'sort': case 'base64': case 'sha256sum': case 'history': case 'echo': case 'whoami': case 'hostname': case 'date': {
        // reading and searching: a quick cyan scan where you are, matching files light up
        this.ringPulse(here, '#00cfff', { radius: 10, dur: 900, width: 0.15 });
        for (const f of [...(event.files || []), ...(event.found || [])].slice(0, 12)) this.flashRecord(this.objects.get(f), '#00cfff', 800);
        if (event.type === 'whoami') this.floatBanner(`👤 ${event.user}`, local3(here, this.layoutInfo.get(view.cwd).heading, 0, 4.4, -6.5), '#baffe6', 3000);
        break;
      }
      case 'pwd': {
        this.ringPulse(here, '#00f5a0', { radius: 30, dur: 1600, width: 0.25 });
        this.flashRecord(cwdRec, '#ffffff', 1100);
        this.runTrailPulse('#d9fff0', 1500);
        const at = local3(here, this.layoutInfo.get(view.cwd).heading, 0, 4.4, -6.5);
        this.floatBanner(`📍 ${event.path}`, at);
        this.hereRing && this.tween(1400, (k) => { this.hereRing.material.opacity = 0.55 + 0.45 * Math.sin(Math.PI * k); });
        break;
      }
      case 'ls': {
        if (event.file) { this.flashRecord(this.objects.get(event.path), '#ffffff', 700); break; }
        const center = this.layoutInfo.get(event.path).pos;
        if (event.all) {
          this.cssPulse('glitch', 520);
          this.ringPulse(center, HIDDEN_COLOR, { radius: 34, dur: 1800, width: 0.5, segments: 6 });
          setTimeout(() => this.ringPulse(center, '#00cfff', { radius: 30, dur: 1500, width: 0.2 }), 180 * this.speed);
        } else {
          this.ringPulse(center, '#00cfff', { radius: 30, dur: 1500, width: 0.2 });
          this.ringPulse(center, '#00cfff', { radius: 18, dur: 1100, width: 0.12 });
        }
        const before = new Map([...this.objects].map(([p, r]) => [p, r.state]));
        this.applyVisibility(view, { animate: true, reveal: event.all ? 'hidden' : null });
        // entries that were already visible acknowledge the scan with a short glow
        for (const p of event.entries) {
          if (before.get(p) === 'shown') this.flashRecord(this.objects.get(p), event.all ? HIDDEN_COLOR : '#00cfff', 700);
        }
        break;
      }
      case 'cd': {
        if (event.direction === 'stay') { this.ringPulse(here, '#00f5a0', { radius: 6, dur: 600 }); break; }
        const dest = this.objects.get(event.to);
        if (dest?.disc) {
          dest.spin = 1;
          this.tween(900, (k) => { dest.disc.material.opacity = dest.disc.material.userData.base * dest.level + 0.7 * Math.sin(Math.PI * Math.min(1, k * 1.3)); });
          this.flashRecord(dest, '#ffffff', 900);
        }
        if (event.direction === 'up') this.runTrailPulse('#00f5a0', 900);
        this.applyVisibility(view, { animate: true, keepArch: event.direction === 'into' ? event.to : null });
        this.rebuildTrail(view.cwd);
        await this.travel(event.from, event.to, event.direction);
        if (dest) { dest.spin = 0; if (dest.arch) this.fadeArch(dest); }
        this.ringPulse(this.layoutInfo.get(view.cwd).pos, '#00f5a0', { radius: 7, dur: 900 });
        break;
      }
      case 'unzip-list': {
        const z = this.objects.get(event.path);
        if (!z) break;
        this.flashRecord(z, '#00cfff', 900);
        this.ringPulse(z.pos, '#00cfff', { radius: 5, dur: 900, width: 0.2 });
        const files = event.entries.filter((e) => !e.endsWith('/')).length;
        this.floatBanner(`📦 ${files} file${files === 1 ? '' : 's'} inside`, z.group.position.clone().add(new THREE.Vector3(0, 2.2, 0)), '#bfefff', 3200);
        break;
      }
      case 'unzip-prompt': {
        const z = this.objects.get(event.path);
        if (!z) break;
        const replace = event.kind === 'replace';
        const c = replace ? '#7fd6ff' : '#ffc45c';
        this.flashRecord(z, c, 1400);
        this.ringPulse(z.pos, c, { radius: 4, dur: 1000, width: 0.25 });
        this.floatBanner(replace ? '↻ replace existing files?' : '🔒 password required', z.group.position.clone().add(new THREE.Vector3(0, 2.2, 0)), replace ? '#bfefff' : '#ffd98a', 3600);
        break;
      }
      case 'unzip': {
        const z = this.objects.get(event.path);
        this.grow(view);
        const at = z ? z.pos : here;
        this.flashRecord(z, '#ffffff', 900);
        this.ringPulse(at, '#ffb547', { radius: 14, dur: 1300, width: 0.3 });
        if (event.protected) {
          this.cssPulse('glitch', 420);
          this.ringPulse(at, '#ffc45c', { radius: 30, dur: 1900, width: 0.15, segments: 6 });
        }
        this.applyVisibility(view, { animate: true });
        break;
      }
      case 'cat': {
        // the file's text unfolds as a hologram; the world lights the file(s) up
        for (const f of event.files || []) this.flashRecord(this.objects.get(f.path), '#ffffff', 700);
        if (event.path && !event.redirect && event.content != null) this.openHologram(event.path, event.content, 'cat');
        else if (event.path && !event.redirect) this.ringPulse(here, '#00cfff', { radius: 9, dur: 800, width: 0.14 });
        break;
      }
      case 'error': {
        this.cssPulse('warn', 650);
        if (event.reason === 'not-found' && event.target) {
          const parent = this.layoutInfo.get(parentOf(event.target)) ? parentOf(event.target) : view.cwd;
          const info = this.layoutInfo.get(parent);
          if (event.cmd === 'cd' || event.cmd === 'ls') {
            this.errorGhost(local3(info.pos, info.heading, 2.5, 0, -15), info.heading + 0.15, 'dir');
          } else {
            this.errorGhost(local3(info.pos, info.heading, -1.5, 1.9, -5.2), info.heading, 'file');
          }
        } else if (event.target && this.objects.get(event.target)) {
          const rec = this.objects.get(event.target);
          if (rec.state === 'shown') { this.shake(rec); this.flashRecord(rec, ERROR_COLOR, 700); }
        } else {
          this.ringPulse(here, ERROR_COLOR, { radius: 5, dur: 600, width: 0.2 });
        }
        break;
      }
      default: break;
    }
  }

  finale() {
    const from = 0;
    this.tween(2600, (k) => this.setAmbience(from + easeOut(k)));
    this.runTrailPulse('#ffffff', 2200);
    if (this.trailMat) this.tween(2600, (k) => { this.trailMat.opacity = 0.5 + 0.45 * easeOut(k); });
    const here = this.layoutInfo.get(this.view.cwd).pos;
    this.ringPulse(here, '#baffe6', { radius: 60, dur: 3200, width: 0.15 });
    for (const rec of this.objects.values()) if (rec.state === 'shown') this.flashRecord(rec, '#ffffff', 1800);
  }

  // ------------------------------------------------------------------ frame
  frame() {
    const now = performance.now();
    const t = this.clock.getElapsedTime();
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      if (now < tw.start) continue;
      const k = Math.min(1, (now - tw.start) / tw.dur);
      tw.update(k);
      if (k >= 1) { this.tweens.splice(i, 1); tw.done?.(); }
    }
    if (!this.reduced) {
      this.particles.rotation.y = t * 0.006;
      this.particles.position.y = Math.sin(t * 0.2) * 0.6;
      this.streamTex.offset.y = -t * (this.streamSpeed ?? 0.25);
    }
    for (const rec of this.objects.values()) {
      if (!rec.group.visible) continue;
      if (rec.torus) rec.torus.rotation.z += (rec.spin ? 0.12 : 0.004) * (this.reduced ? 0.2 : 1);
      if (rec.icon && !this.reduced) rec.icon.position.y = rec.iconY + Math.sin(t * 1.2 + rec.node.path.length) * 0.06;
      if (rec.body && !rec.flying && !this.reduced) {
        rec.group.position.y = rec.pos.y + Math.sin(t * 1.1 + rec.phase) * 0.12;
        rec.body.rotation.y = (fileKind(rec.node.name) === 'archive' ? 0.6 : 0) + Math.sin(t * 0.5 + rec.phase) * 0.18;
      }
    }
    if (this.restPos && !this.cameraBusy) {
      this.camera.position.copy(this.restPos);
      if (!this.reduced) { this.camera.position.y += Math.sin(t * 0.35) * 0.07; this.camera.position.x += Math.sin(t * 0.22) * 0.05; }
    }
    this.camera.lookAt(this.camTarget);
    if (this.holo) this.holo.lookAt(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('wheel', this.onHoloWheel);
    this.renderer.domElement.removeEventListener('pointerdown', this.onHoloDown);
    window.removeEventListener('pointermove', this.onHoloDrag);
    window.removeEventListener('pointerup', this.onHoloUp);
    this.clearWorld();
    this.disposeTree(this.scene);
    for (const v of Object.values(this.shared)) v.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { THREE, makeLabel, radialTexture, shapeOf, crispText, v3, local3 };
