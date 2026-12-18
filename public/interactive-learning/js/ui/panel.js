// The GUI panel: a floating overlay beside the world that shows readable,
// scrollable content without making you read the terminal. It handles four
// things, all sharing one box:
//   • text   — a file's contents (scrolls when long)
//   • image  — an image opened with `display`
//   • man    — a manual page
//   • prompt — an interactive question (e.g. cupp), with its own input
//
// The panel never touches the simulated filesystem. main.js decides what to
// show from shell events, and routes a prompt answer back through the terminal.

import { esc } from './terminal.js';

export function createPanel({ root, onClose, onSubmit }) {
  root.className = 'panel';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Viewer');

  root.innerHTML = `
    <div class="panel-head">
      <span class="panel-title" id="panelTitle"></span>
      <span class="panel-tag" id="panelTag"></span>
      <button class="panel-close" id="panelClose" type="button" aria-label="Close (Esc)">✕</button>
    </div>
    <div class="panel-body" id="panelBody" tabindex="0"></div>
    <form class="panel-ask" id="panelAsk" hidden autocomplete="off">
      <label class="panel-ask-label" id="panelAskLabel" for="panelAskInput"></label>
      <div class="panel-ask-row">
        <input class="panel-ask-input" id="panelAskInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="200">
        <button class="panel-ask-go" type="submit">Enter ↵</button>
      </div>
      <p class="panel-ask-hint" id="panelAskHint"></p>
    </form>`;

  const titleEl = root.querySelector('#panelTitle');
  const tagEl = root.querySelector('#panelTag');
  const bodyEl = root.querySelector('#panelBody');
  const askEl = root.querySelector('#panelAsk');
  const askLabel = root.querySelector('#panelAskLabel');
  const askInput = root.querySelector('#panelAskInput');
  const askHint = root.querySelector('#panelAskHint');

  let mode = null;           // null | 'text' | 'image' | 'man' | 'prompt'
  let promptLog = [];        // [{ label, value }] answered so far this prompt session
  let pendingLabel = null;   // the question currently shown

  root.querySelector('#panelClose').addEventListener('click', () => { close(); onClose?.(); });

  askEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = askInput.value;
    askInput.value = '';
    // remember the answer so the transcript can show it (masked if it was secret)
    if (pendingLabel != null) promptLog.push({ label: pendingLabel, value: askInput.type === 'password' ? '••••••' : value });
    onSubmit?.(value);
  });

  function show() { root.hidden = false; root.classList.remove('leaving'); }
  function reset() { askEl.hidden = true; bodyEl.scrollTop = 0; }

  function head(title, tag) {
    titleEl.textContent = title || '';
    tagEl.textContent = tag || '';
  }

  // -------------------------------------------------------------- text
  function text({ title, content, tag = 'cat' }) {
    mode = 'text'; promptLog = []; pendingLabel = null;
    show(); reset();
    head(title, tag);
    const pre = document.createElement('pre');
    pre.className = 'panel-file';
    pre.textContent = content.replace(/\n+$/, '');
    bodyEl.innerHTML = '';
    bodyEl.appendChild(pre);
    bodyEl.scrollTop = 0;
  }

  // -------------------------------------------------------------- man page
  function man({ name, page }) {
    mode = 'man'; promptLog = []; pendingLabel = null;
    show(); reset();
    head(`${name}(1)`, 'man');
    const opt = (page.options || []).map(([f, d]) => `<div class="man-row"><code>${esc(f)}</code><span>${esc(d)}</span></div>`).join('');
    const ex = (page.examples || []).map(([c, d]) => `<div class="man-ex"><code>${esc(c)}</code><span>${esc(d)}</span></div>`).join('');
    const see = (page.see || []).length ? `<div class="man-sec"><h4>SEE ALSO</h4><p>${page.see.map((s) => `<code>${esc(s)}</code>`).join(', ')} — try <code>man ${esc(page.see[0])}</code></p></div>` : '';
    bodyEl.innerHTML = `
      <div class="man">
        <div class="man-sec"><h4>NAME</h4><p><code>${esc(name)}</code> — ${esc(page.summary)}</p></div>
        <div class="man-sec"><h4>SYNOPSIS</h4><p class="man-syn">${esc(page.synopsis)}</p></div>
        ${opt ? `<div class="man-sec"><h4>OPTIONS</h4>${opt}</div>` : ''}
        ${ex ? `<div class="man-sec"><h4>EXAMPLES</h4>${ex}</div>` : ''}
        ${see}
      </div>`;
    bodyEl.scrollTop = 0;
  }

  // -------------------------------------------------------------- image
  function image({ name, image: img }) {
    mode = 'image'; promptLog = []; pendingLabel = null;
    show(); reset();
    head(name, 'image');
    const tone = img.tone || ['#1b2b4a', '#0c1830'];
    const banner = img.banner ? `<div class="photo-banner">${esc(img.banner)}</div>` : '';
    const subject = img.subject ? `<div class="photo-subject" aria-hidden="true">${esc(img.subject)}</div>` : '';
    const caption = img.caption ? `<div class="photo-caption">${esc(img.caption)}</div>` : '';
    bodyEl.innerHTML = `
      <figure class="photo" style="--t1:${esc(tone[0])};--t2:${esc(tone[1])}">
        <div class="photo-frame">
          ${banner}
          ${subject}
          ${caption}
        </div>
        <figcaption class="photo-alt">${esc(img.alt || 'An image file.')}</figcaption>
      </figure>`;
    bodyEl.scrollTop = 0;
  }

  // -------------------------------------------------------------- prompt
  /** Show an interactive question. Called again for each step of e.g. cupp. */
  function prompt({ title, tag, label, secret = false, hint = '' }) {
    const fresh = mode !== 'prompt';
    mode = 'prompt';
    if (fresh) promptLog = [];
    pendingLabel = label;
    show();
    head(title, tag);
    // transcript of what has been answered so far
    bodyEl.innerHTML = promptLog.length
      ? `<div class="ask-log">${promptLog.map((e) => `<div class="ask-log-row"><span class="ask-log-q">${esc(e.label)}</span><span class="ask-log-a">${esc(e.value || '—')}</span></div>`).join('')}</div>`
      : `<p class="ask-intro">Answer here, or type in the terminal — either works.</p>`;
    askEl.hidden = false;
    askLabel.textContent = label;
    askInput.type = secret ? 'password' : 'text';
    askInput.setAttribute('aria-label', secret ? 'Answer (hidden while you type)' : label || 'Answer');
    askHint.textContent = hint || (secret ? 'Hidden as you type.' : '');
    bodyEl.scrollTop = bodyEl.scrollHeight;
    // focus the field so the keyboard goes here, not the terminal
    requestAnimationFrame(() => askInput.focus({ preventScroll: true }));
  }

  function closePrompt() {
    if (mode === 'prompt') close();
  }

  function close() {
    if (root.hidden) return;
    mode = null; promptLog = []; pendingLabel = null;
    askEl.hidden = true;
    root.classList.add('leaving');
    const el = root;
    setTimeout(() => { if (el.classList.contains('leaving')) { el.hidden = true; el.classList.remove('leaving'); } }, 200);
  }

  return {
    text, man, image, prompt, closePrompt, close,
    get isOpen() { return !root.hidden; },
    get isPrompt() { return mode === 'prompt'; },
    focusInput: () => { if (mode === 'prompt') askInput.focus({ preventScroll: true }); },
  };
}
