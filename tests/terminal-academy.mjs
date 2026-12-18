// Unit tests for the Terminal Academy filesystem + command interpreter.
// Run: node tests/terminal-academy.mjs
import assert from 'node:assert/strict';
import { buildMachine } from '../public/interactive-learning/js/fs/filesystem.js';
import { lessonMachine, practiceMachine, archivesMachine, vaultMachine, PRACTICE_TARGET, VAULT_PASSWORD, VAULT_ARCHIVE } from '../public/interactive-learning/js/fs/machines.js';
import { resolvePath, displayPath, pathChain, parentOf } from '../public/interactive-learning/js/fs/path.js';
import { createShell, tokenize } from '../public/interactive-learning/js/fs/shell.js';

let count = 0;
const check = (name, fn) => { fn(); count++; console.log('PASS', name); };
const text = (res) => res.out.map((l) => l.map((s) => s.t).join('')).join('\n');
const fresh = () => createShell(buildMachine(lessonMachine()));

// --- paths -----------------------------------------------------------------
check('relative path', () => assert.equal(resolvePath('/home/rookie', 'Documents', '/home/rookie'), '/home/rookie/Documents'));
check('parent path', () => assert.equal(resolvePath('/home/rookie/Documents', '..', '/home/rookie'), '/home/rookie'));
check('cannot climb above root', () => assert.equal(resolvePath('/home', '../../../../etc', '/home/rookie'), '/etc'));
check('tilde', () => assert.equal(resolvePath('/', '~/Documents', '/home/rookie'), '/home/rookie/Documents'));
check('absolute + dots', () => assert.equal(resolvePath('/x', '/home/./rookie//Documents/', '/home/rookie'), '/home/rookie/Documents'));
check('display path', () => assert.equal(displayPath('/home/rookie/Documents', '/home/rookie'), '~/Documents'));
check('display outside home', () => assert.equal(displayPath('/home', '/home/rookie'), '/home'));
check('path chain', () => assert.deepEqual(pathChain('/home/rookie'), ['/', '/home', '/home/rookie']));
check('parent of root', () => assert.equal(parentOf('/'), '/'));

// --- tokenizer -------------------------------------------------------------
check('tokenize spaces', () => assert.deepEqual(tokenize('  ls   -a  ').words, ['ls', '-a']));
check('tokenize quotes', () => assert.deepEqual(tokenize('cat "my file.txt"').words, ['cat', 'my file.txt']));
check('tokenize unclosed', () => assert.ok(tokenize('cat "oops').error));

// --- the nine lesson interactions, in order --------------------------------
const sh = fresh();
check('1 pwd', () => { const r = sh.run('pwd'); assert.equal(text(r), '/home/rookie'); assert.equal(r.event.type, 'pwd'); });
check('2 ls hides dotfiles', () => assert.equal(text(sh.run('ls')), 'Desktop  Documents  Downloads'));
check('3 cd Documents', () => { const r = sh.run('cd Documents'); assert.equal(r.event.direction, 'into'); assert.equal(sh.cwd, '/home/rookie/Documents'); assert.equal(sh.prompt().dir, '~/Documents'); });
check('4 ls in Documents', () => assert.equal(text(sh.run('ls')), 'notes.txt  project'));
check('5 cat notes.txt', () => { const r = sh.run('cat notes.txt'); assert.equal(text(r), 'This machine contains more than it appears.\nKeep exploring.'); assert.equal(r.event.path, '/home/rookie/Documents/notes.txt'); });
check('6 cd ..', () => { const r = sh.run('cd ..'); assert.equal(r.event.direction, 'up'); assert.equal(sh.prompt().dir, '~'); });
check('7 ls -a', () => { const r = sh.run('ls -a'); assert.equal(text(r), '.  ..  Desktop  Documents  Downloads  .hidden'); assert.ok(r.event.all); });
check('8 cd .hidden', () => { sh.run('cd .hidden'); assert.equal(sh.cwd, '/home/rookie/.hidden'); });
check('9 cat message.txt', () => assert.match(text(sh.run('cat message.txt')), /^You found me\./));

// --- errors never change state ---------------------------------------------
check('typo in cd', () => {
  const s = fresh(); const r = s.run('cd Documnts');
  assert.equal(text(r), 'bash: cd: Documnts: No such file or directory');
  assert.equal(r.ok, false); assert.equal(r.event.reason, 'not-found'); assert.equal(s.cwd, '/home/rookie');
});
check('cd into a file', () => { const s = fresh(); s.run('cd Documents'); const r = s.run('cd notes.txt'); assert.equal(text(r), 'bash: cd: notes.txt: Not a directory'); assert.equal(s.cwd, '/home/rookie/Documents'); });
check('cat missing', () => assert.equal(text(fresh().run('cat missing.txt')), 'cat: missing.txt: No such file or directory'));
check('cat a directory', () => assert.equal(text(fresh().run('cat Documents')), 'cat: Documents: Is a directory'));
check('unknown command', () => { const r = fresh().run('lss'); assert.equal(text(r), 'bash: lss: command not found'); assert.equal(r.event.reason, 'unknown-command'); });
check('real but unavailable command is not "not found"', () => assert.match(text(fresh().run('nano notes.txt')), /isn't available/));
check('unsupported ls flag', () => assert.match(text(fresh().run('ls -R')), /-R option isn't available/));
check('cd too many args', () => assert.equal(text(fresh().run('cd a b')), 'bash: cd: too many arguments'));
check('empty input', () => assert.equal(fresh().run('   ').event.type, 'noop'));
check('long input rejected', () => assert.equal(fresh().run('x'.repeat(500)).ok, false));
check('no chaining, substitution or eval of input', () => {
  const s = fresh();
  for (const bad of ['pwd; cd Documents', 'ls && cd Documents', 'echo $(pwd)', 'cat `x`', 'cat < notes.txt', 'ls & cd Documents']) {
    const r = s.run(bad); assert.equal(r.ok, false); assert.match(text(r), /isn't available/);
  }
  assert.equal(s.cwd, '/home/rookie');
});
check('prototype names are not commands', () => assert.equal(fresh().run('constructor').event.reason, 'unknown-command'));
check('__proto__ path is just missing', () => assert.equal(fresh().run('cd __proto__').ok, false));

// --- general shell behaviour ----------------------------------------------
check('cd with no args goes home', () => { const s = fresh(); s.run('cd Documents/project'); s.run('cd'); assert.equal(s.cwd, '/home/rookie'); });
check('multi-segment cd', () => { const s = fresh(); const r = s.run('cd Documents/project'); assert.equal(r.event.direction, 'jump'); assert.equal(s.cwd, '/home/rookie/Documents/project'); });
check('cd .. at root stays at root', () => { const s = fresh(); s.run('cd /'); s.run('cd ..'); assert.equal(s.cwd, '/'); });
check('ls a path', () => assert.equal(text(fresh().run('ls Documents')), 'notes.txt  project'));
check('ls a file', () => assert.equal(text(fresh().run('ls Documents/notes.txt')), 'Documents/notes.txt'));
check('ls root', () => assert.equal(text(fresh().run('ls /')), 'home'));
check('cat two files', () => assert.equal(fresh().run('cat Desktop/welcome.txt Documents/notes.txt').event.files.length, 2));
check('cat absolute path', () => assert.match(text(fresh().run('cat /home/rookie/.hidden/message.txt')), /You found me/));
check('ls -a in empty-ish dir', () => assert.equal(text(fresh().run('ls -a Desktop')), '.  ..  welcome.txt'));
check('dir output is classed', () => assert.equal(fresh().run('ls').out[0][0].c, 'dir'));

// --- practice machine ------------------------------------------------------
check('practice machine is different', () => {
  const p = createShell(buildMachine(practiceMachine()));
  assert.equal(p.cwd, '/home/operator');
  assert.equal(text(p.run('ls')), 'backups  logs  projects  readme.txt');
  assert.equal(p.run('cd Documents').ok, false);
});
check('practice target needs ls -a', () => {
  const p = createShell(buildMachine(practiceMachine()));
  p.run('cd projects/radio');
  assert.equal(text(p.run('ls')), 'frequencies.txt');
  assert.match(text(p.run('ls -a')), /\.archive/);
  p.run('cd .archive');
  const r = p.run('cat transmission.txt');
  assert.equal(r.event.path, PRACTICE_TARGET);
});
check('machines are independent copies', () => {
  const a = buildMachine(lessonMachine()), b = buildMachine(lessonMachine());
  assert.notEqual(a.fs.root, b.fs.root);
});

// --- root: you can climb all the way to / and it only holds /home ---------
check('cd .. climbs to /home then /', () => {
  const s = fresh(); s.run('cd ..'); assert.equal(s.cwd, '/home'); s.run('cd ..'); assert.equal(s.cwd, '/');
  assert.equal(text(s.run('pwd')), '/'); assert.equal(text(s.run('ls -a')), '.  ..  home');
});
check('every machine root holds only home', () => {
  for (const m of [lessonMachine, practiceMachine, archivesMachine, vaultMachine]) assert.deepEqual([...buildMachine(m()).fs.root.children.keys()], ['home']);
});

// --- unzip ---------------------------------------------------------------
const arc = () => { const s = createShell(buildMachine(archivesMachine())); s.run('cd Downloads'); return s; };
check('unzip -l lists without extracting', () => { const s = arc(); const r = s.run('unzip -l supplies.zip'); assert.match(text(r), /supplies\/manifest\.txt/); assert.equal(r.event.type, 'unzip-list'); assert.equal(text(s.run('ls')), 'locked.zip  supplies.zip'); });
check('unzip extracts into the current directory', () => { const s = arc(); const r = s.run('unzip supplies.zip'); assert.deepEqual(r.event.top, ['/home/rookie/Downloads/supplies']); assert.equal(text(s.run('ls supplies')), 'manifest.txt  map.txt'); });
check('unzip extracts where you are, not where the zip is', () => { const s = createShell(buildMachine(archivesMachine())); s.run('unzip Downloads/supplies.zip'); assert.equal(text(s.run('ls')), 'Desktop  Downloads  supplies  welcome.txt'); });
check('unzip twice asks to replace', () => {
  const s = arc(); s.run('unzip supplies.zip');
  const r = s.run('unzip supplies.zip'); assert.equal(r.event.kind, 'replace'); assert.match(s.awaiting.label, /^replace supplies\/manifest\.txt\? \[y\]es, \[n\]o/); assert.equal(s.awaiting.secret, false);
  const y = s.run('y'); assert.equal(y.event.type, 'unzip'); assert.ok(y.event.replaced); assert.equal(s.awaiting, null);
  assert.equal(text(s.run('ls supplies')), 'manifest.txt  map.txt');
});
check('replace: no keeps files and still counts as an unzip', () => { const s = arc(); s.run('unzip supplies.zip'); s.run('unzip supplies.zip'); const r = s.run('n'); assert.equal(r.event.type, 'unzip'); assert.ok(r.event.skipped); assert.match(text(r), /kept the existing file/); });
check('replace: invalid answer asks again', () => { const s = arc(); s.run('unzip supplies.zip'); s.run('unzip supplies.zip'); const r = s.run('maybe'); assert.equal(r.ok, false); assert.ok(s.awaiting); assert.equal(s.run('A').event.type, 'unzip'); });
check('replace keeps files added since', () => { const m = buildMachine(archivesMachine()); const s = createShell(m); s.run('cd Downloads'); s.run('unzip supplies.zip'); m.fs.addTree('/home/rookie/Downloads/supplies', { 'mine.txt': 'x' }); s.run('unzip supplies.zip'); s.run('y'); assert.equal(text(s.run('ls supplies')), 'manifest.txt  map.txt  mine.txt'); });
check('locked + existing: replace first, then password', () => {
  const s = arc(); s.run('unzip locked.zip'); s.run('lantern');
  s.run('unzip locked.zip'); assert.equal(s.awaiting.secret, false); s.run('y');
  assert.equal(s.awaiting.secret, true); assert.equal(s.run('lantern').event.type, 'unzip');
});
check('password prompt then correct password', () => {
  const s = arc(); const r = s.run('unzip locked.zip');
  assert.equal(r.event.type, 'unzip-prompt'); assert.equal(s.awaiting.label, '[locked.zip] secret/note.txt password: ');
  const r2 = s.run('lantern'); assert.equal(r2.event.type, 'unzip'); assert.equal(s.awaiting, null);
  assert.match(text(s.run('cat secret/note.txt')), /unlocked/);
});
check('wrong password skips and changes nothing', () => {
  const s = arc(); s.run('unzip locked.zip'); const r = s.run('LANTERN');
  assert.equal(r.ok, false); assert.equal(r.event.reason, 'bad-password'); assert.match(text(r), /incorrect password/);
  assert.equal(text(s.run('ls')), 'locked.zip  supplies.zip');
});
check('password text is not treated as a command', () => { const s = arc(); s.run('unzip locked.zip'); const r = s.run('cd ..'); assert.equal(r.event.reason, 'bad-password'); assert.equal(s.cwd, '/home/rookie/Downloads'); });
check('cancel a password prompt', () => { const s = arc(); s.run('unzip locked.zip'); assert.ok(s.cancel()); assert.equal(s.awaiting, null); assert.equal(s.run('pwd').event.type, 'pwd'); });
check('unzip -P', () => { const s = arc(); assert.equal(s.run('unzip -P lantern locked.zip').event.type, 'unzip'); });
check('unzip a text file', () => assert.equal(arc().run('unzip ../welcome.txt').event.reason, 'not-zip'));
check('unzip missing', () => assert.match(text(arc().run('unzip nope.zip')), /cannot find or open nope\.zip/));
check('unzip with no file', () => assert.match(text(arc().run('unzip')), /usage/));
check('cat on a zip shows bytes, not contents', () => assert.match(text(arc().run('cat supplies.zip')), /^PK/));
check('the lesson 1 zip is a real archive now', () => { const s = fresh(); s.run('cd Downloads'); assert.equal(s.run('unzip old_file.zip').event.type, 'unzip'); });

// --- The Vault: solvable only by following the clues ----------------------
check('vault: fragments are hidden from plain ls', () => {
  const v = createShell(buildMachine(vaultMachine()));
  assert.ok(!/part1/.test(text(v.run('ls reports/archive'))));
  assert.ok(!/cache/.test(text(v.run('ls tools/scanner'))));
  assert.ok(!/part3/.test(text(v.run('ls personal/photos'))));
  assert.ok(!/diary/.test(text(v.run('ls personal'))));
});
check('vault: full solve from the clues', () => {
  const v = createShell(buildMachine(vaultMachine()));
  assert.match(text(v.run('cat briefing.txt')), /Start with the mail/);
  assert.match(text(v.run('cat mail/inbox/msg_001.txt')), /old reports/);
  v.run('cd reports/archive'); assert.match(text(v.run('ls -a')), /\.part1\.txt/);
  const p1 = text(v.run('cat .part1.txt')).match(/^ {4}(\S+)$/m)[1];
  v.run('cd ~/tools/scanner'); assert.match(text(v.run('ls -a')), /\.cache/);
  const p2 = text(v.run('cat .cache/part2.txt')).match(/^ {4}(\S+)$/m)[1];
  v.run('cd ~/personal/photos'); assert.match(text(v.run('ls -a')), /\.part3\.txt/);
  const p3 = text(v.run('cat .part3.txt')).match(/^ {4}(\S+)$/m)[1];
  const pw = `${p1}-${p2}-${p3}`;
  assert.equal(pw, VAULT_PASSWORD);
  v.run('cd ~/vault');
  assert.equal(v.run('unzip top_secret.zip').event.type, 'unzip-prompt');
  const r = v.run(pw);
  assert.equal(r.event.type, 'unzip'); assert.equal(r.event.path, VAULT_ARCHIVE);
  assert.match(text(v.run('ls top_secret')), /nuclear_launch_codes\.txt/);
  assert.match(text(v.run('cat top_secret/area_54_secrets.txt')), /snacks/);
});

// --- Lessons 3-6 commands --------------------------------------------------
const sh2 = () => createShell(buildMachine(lessonMachine()));
check('whoami / hostname', () => { const s = sh2(); assert.equal(text(s.run('whoami')), 'rookie'); assert.equal(text(s.run('hostname')), 'machine'); });
check('mkdir, exists, -p', () => {
  const s = sh2(); assert.equal(s.run('mkdir projects').event.type, 'mkdir');
  assert.equal(text(s.run('mkdir projects')), "mkdir: cannot create directory 'projects': File exists");
  assert.match(text(s.run('mkdir a/b')), /No such file or directory/);
  assert.deepEqual(s.run('mkdir -p a/b/c').event.paths, ['/home/rookie/a', '/home/rookie/a/b', '/home/rookie/a/b/c']);
});
check('touch creates empty file, records the change', () => { const s = sh2(); const r = s.run('touch todo.txt'); assert.equal(r.event.fsChange.created[0].path, '/home/rookie/todo.txt'); assert.equal(text(s.run('cat todo.txt')), ''); });
check('echo > and >>', () => { const s = sh2(); s.run('echo "buy milk" > todo.txt'); s.run('echo "call mom" >> todo.txt'); assert.equal(text(s.run('cat todo.txt')), 'buy milk\ncall mom'); });
check('redirect event says where', () => { const r = sh2().run('echo hi > a.txt'); assert.equal(r.event.redirect.path, '/home/rookie/a.txt'); assert.ok(r.event.redirect.created); });
check('rmdir only removes empty directories', () => {
  const s = sh2(); s.run('mkdir -p a/b');
  assert.equal(text(s.run('rmdir a')), "rmdir: failed to remove 'a': Directory not empty");
  assert.equal(s.run('rmdir a/b').event.type, 'rmdir'); assert.equal(s.run('rmdir a').event.type, 'rmdir');
});
check('rm file, rm dir needs -r', () => {
  const s = sh2(); s.run('touch x'); assert.equal(s.run('rm x').event.type, 'rm');
  assert.equal(text(s.run('rm Desktop')), "rm: cannot remove 'Desktop': Is a directory");
  assert.equal(s.run('rm -r Desktop').event.recursive, true); assert.ok(!/Desktop/.test(text(s.run('ls'))));
});
check('rm safety rails', () => {
  const s = sh2();
  assert.match(text(s.run('rm -r /')), /dangerous/); assert.match(text(s.run('rm -r ~')), /home directory/);
  s.run('cd Documents'); assert.match(text(s.run('rm -r ../Documents')), /inside it/); assert.equal(s.run('ls').event.type, 'ls');
});
check('cp file, cp -r directory', () => {
  const s = sh2(); s.run('cp Documents/notes.txt copy.txt'); assert.match(text(s.run('cat copy.txt')), /more than it appears/);
  assert.match(text(s.run('cp Documents backup')), /omitting directory/);
  s.run('cp -r Documents backup'); assert.equal(text(s.run('ls backup')), 'notes.txt  project');
});
check('mv renames and moves', () => {
  const s = sh2(); s.run('touch a.txt'); const r = s.run('mv a.txt b.txt'); assert.ok(r.event.moves[0].rename);
  s.run('mv b.txt Documents/'); assert.equal(text(s.run('ls Documents')), 'b.txt  notes.txt  project');
  assert.match(text(s.run('mv Documents Documents/project')), /subdirectory of itself/);
});
check('wildcards expand like bash', () => {
  const s = sh2(); s.run('touch a.jpg b.jpg c.txt'); s.run('mkdir pics'); s.run('mv *.jpg pics/');
  assert.equal(text(s.run('ls pics')), 'a.jpg  b.jpg'); assert.match(text(s.run('ls *.png')), /cannot access '\*\.png'/);
  assert.equal(text(s.run('echo "*.txt"')), '*.txt');
});
check('head / tail / wc', () => {
  const s = sh2(); s.run('cd Documents');
  assert.equal(text(s.run('head -n 1 notes.txt')), 'This machine contains more than it appears.');
  assert.equal(text(s.run('tail -1 notes.txt')), 'Keep exploring.');
  assert.equal(text(s.run('wc -l notes.txt')), '2 notes.txt');
});
check('grep, -i, -n, -c, -r', () => {
  const s = sh2();
  assert.equal(text(s.run('grep keep Documents/notes.txt')), '');
  assert.equal(text(s.run('grep -i keep Documents/notes.txt')), 'Keep exploring.');
  assert.equal(text(s.run('grep -n Keep Documents/notes.txt')), '2:Keep exploring.');
  assert.equal(text(s.run('grep -c machine Documents/notes.txt')), '1');
  assert.equal(s.run('grep -r machine .').event.matches, 3);
});
check('pipes', () => {
  const s = sh2();
  assert.equal(text(s.run('ls | wc -l')), '3');
  assert.equal(text(s.run('cat Documents/notes.txt | grep -i keep | wc -l')), '1');
  assert.match(text(s.run('cd .. | ls')), /can't be used in a pipe/);
  assert.match(text(s.run('ls | touch x')), /can't be used in a pipe/);
});
check('find -name / -type', () => {
  const s = sh2(); assert.match(text(s.run('find . -name "*.txt"')), /\.\/Documents\/notes\.txt/);
  assert.equal(text(s.run('find . -type d -name project')), './Documents/project');
});
check('history keeps commands, not passwords', () => {
  const s = createShell(buildMachine(archivesMachine())); s.run('cd Downloads'); s.run('unzip locked.zip'); s.run('lantern');
  const h = text(s.run('history')); assert.match(h, /unzip locked\.zip/); assert.ok(!/lantern/.test(h));
});
check('base64 encode / decode match GNU', () => {
  const s = sh2(); assert.equal(text(s.run('echo hello | base64')), 'aGVsbG8K');
  assert.equal(text(s.run('echo aGVsbG8K | base64 -d')), 'hello'); assert.equal(text(s.run('echo "%%%" | base64 -d')), 'base64: invalid input');
});
check('sha256sum matches the real hash', () => assert.equal(text(sh2().run('echo hello | sha256sum')), '5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03  -'));
check('sha256sum -c verifies a list', () => {
  const s = sh2(); s.run('cd Documents'); s.run('sha256sum notes.txt > sums.txt');
  assert.equal(text(s.run('sha256sum -c sums.txt')), 'notes.txt: OK');
  s.run('echo tampered >> notes.txt'); assert.match(text(s.run('sha256sum -c sums.txt')), /notes\.txt: FAILED/);
});
check('gpg -c then gpg -d', () => {
  const s = sh2(); s.run('echo "top secret" > plan.txt');
  assert.equal(s.run('gpg -c plan.txt').event.type, 'gpg-prompt'); assert.equal(s.awaiting.secret, true);
  s.run('pa55'); assert.equal(s.awaiting.label, 'Repeat passphrase: '); const r = s.run('pa55'); assert.equal(r.event.type, 'gpg-encrypt');
  assert.ok(!/top secret/.test(text(s.run('cat plan.txt.gpg'))));
  s.run('gpg -d plan.txt.gpg'); assert.match(text(s.run('nope')), /Bad session key/);
  s.run('gpg -d plan.txt.gpg'); assert.match(text(s.run('pa55')), /top secret/);
  s.run('gpg -o out.txt -d plan.txt.gpg'); s.run('pa55'); assert.equal(text(s.run('cat out.txt')), 'top secret');
});
check('gpg mismatched passphrases encrypt nothing', () => { const s = sh2(); s.run('gpg -c Documents/notes.txt'); s.run('a'); assert.match(text(s.run('b')), /do not match/); assert.ok(!/gpg/.test(text(s.run('ls Documents')))); });
check('ls -l shows sizes and times', () => assert.match(text(sh2().run('ls -l Documents')), /^total \d+\n-rw-r--r--\s+1 rookie rookie\s+\d+ Nov 20 09:14 notes\.txt/));


// ---------------------------------------------------------------- beta lessons 3–6 + Test 3
// Walk every guided step with its intended commands: each step must complete on
// exactly the last command of its script, never earlier.
{
  const { missions } = await import('../public/interactive-learning/js/lessons/missions.js');
  const scripts = {
    files: [['whoami'], ['mkdir projects'], ['cd projects'], ['touch todo.txt'], ['echo "buy milk" > todo.txt'], ['cat todo.txt'], ['cd ..', 'rm junk.tmp'], ['rmdir empty_box'], ['rm -r old_stuff']],
    organize: [['cd Desktop', 'ls'], ['ls -l'], ['mkdir photos'], ['mv beach.jpg photos/'], ['mv *.jpg photos/'], ['mv report_draft.txt report.txt'], ['cp report.txt report_backup.txt'], ['cp -r photos photos_backup']],
    search: [['cd logs', 'ls'], ['head app.log'], ['tail -n 5 app.log'], ['wc -l app.log'], ['grep ERROR app.log'], ['grep -i disk app.log | wc -l'], ['find ~ -name "*.conf"'], ['cat ~/server/settings/backup.conf'], ['history']],
    ciphers: [['cat message.b64'], ['base64 -d message.b64'], ['echo hello | base64'], ['cd downloads', 'sha256sum installer.sh'], ['sha256sum -c installer.sha256'], ['cd ~', 'gpg -d vault.txt.gpg', 'moonlight'], ['gpg -c diary.txt', 'secret1', 'secret1'], ['rm diary.txt']],
    cracking: [['cat reminder.txt'], ['echo password > words.txt'], ['echo letmein >> words.txt'], ['echo sunshine >> words.txt', 'echo dragon >> words.txt', 'echo football >> words.txt'], ['cat words.txt'], ['fcrackzip -u -D -p words.txt backup.zip'], ['unzip -P sunshine backup.zip']],
    cupp: [['cat dossier.txt'], ['cupp -i', 'Daniel', 'Carter', 'danny', '23052001', 'Simba', 'Hollis', 'n', 'n', 'n'], ['fcrackzip -u -D -p daniel.txt report.zip'], ['unzip -P Simba2001 report.zip']],
    crunch: [['cat note.txt'], ['crunch 1 2 ab'], ['crunch 6 6 -t node%% -o list.txt'], ['fcrackzip -u -D -p list.txt evidence.zip'], ['unzip -P node42 evidence.zip']],
  };
  for (const [id, script] of Object.entries(scripts)) {
    const m = missions.find((x) => x.id === id);
    check(`${id}: script covers every step`, () => assert.equal(script.length, m.steps.length));
    const machine = buildMachine(m.machine()); const s = createShell(machine);
    script.forEach((cmds, i) => check(`${id} step ${i + 1} (${m.steps[i].id})`, () => {
      cmds.forEach((c, k) => {
        const r = s.run(c);
        const hit = !!m.steps[i].done(r.event, null, machine.fs);
        assert.equal(hit, k === cmds.length - 1, `"${c}" → ${JSON.stringify(r.event).slice(0, 160)} ${text(r).slice(0, 200)}`);
      });
    }));
  }
  const mole = missions.find((x) => x.id === 'mole');
  check('mole: full solve', () => {
    const machine = buildMachine(mole.machine()); const s = createShell(machine);
    const t = (c) => text(s.run(c));
    assert.match(t('grep 03: logs/door.log'), /B-77/);
    assert.match(t('grep -i attachment logs/email.log'), /msg\.b64/);
    assert.match(t('base64 -d inbox/msg.b64'), /nightjar/);
    s.run('gpg -d archive/staff.txt.gpg'); assert.match(text(s.run('nightjar')), /B-77\s+Felix Morrow/);
    s.run('mkdir case');
    assert.ok(!mole.done(s.run('echo "Dana Price" > case/mole.txt').event, machine.fs));
    assert.ok(mole.done(s.run('echo "Felix Morrow" > case/mole.txt').event, machine.fs));
  });
  const breakin = missions.find((x) => x.id === 'breakin');
  check('breakin: full solve (explore → display → cupp → crack → unzip)', () => {
    const machine = buildMachine(breakin.machine()); const s = createShell(machine);
    const t = (c) => text(s.run(c));
    // name + nickname are in the résumé
    assert.match(t('cat Documents/resume.txt'), /Marcus Hale/i);
    assert.match(t('cat Documents/resume.txt'), /Ace/);
    // the pet's name lives only in the photo — opened with `display`
    assert.ok(!text(s.run('ls')).includes('.secret.zip'), 'the archive is hidden from a plain ls');
    const pic = s.run('display Pictures/lake.jpg');
    assert.equal(pic.event.type, 'image');
    assert.match(JSON.stringify(pic.event.image), /Rex/i);
    // the birth year lives only in a hidden file; the archive is hidden too
    assert.match(t('ls -a'), /\.private/);
    assert.match(t('ls -a'), /\.secret\.zip/);
    assert.match(t('cat .private/id-scan.txt'), /1996/);
    // build the wordlist from what we found
    s.run('cupp -i');
    for (const a of ['Marcus', 'Hale', 'Ace', '09111996', 'Rex', '', 'n', 'n', 'n']) s.run(a);
    assert.match(t('cat marcus.txt'), /Rex1996/);
    // crack, then open — done only fires on the unzip of the right archive
    assert.match(t('fcrackzip -u -D -p marcus.txt .secret.zip'), /Rex1996/);
    assert.ok(!breakin.done(s.run('fcrackzip -u -D -p marcus.txt .secret.zip').event));
    assert.ok(breakin.done(s.run('unzip -P Rex1996 .secret.zip').event));
  });
  check('man and display commands', () => {
    const machine = buildMachine(breakin.machine()); const s = createShell(machine);
    const man = s.run('man ls');
    assert.equal(man.event.type, 'man'); assert.ok(man.event.page.summary);
    assert.equal(s.run('man nope').ok, false);
    assert.match(text(s.run('man')), /base64/); // bare man lists available pages
    const img = s.run('display Pictures/lake.jpg');
    assert.equal(img.event.type, 'image'); assert.ok(img.event.image.caption);
    assert.equal(s.run('display Documents/resume.txt').ok, false); // not an image
    assert.match(text(s.run('cat Pictures/lake.jpg')), /display/); // cat hints to open it
    assert.equal(s.run('man ls | grep x').ok, false); // man stands alone, no pipe
  });
}
console.log(`\n${count} checks passed`);
