// Lessons 7-9 + the final test: password auditing tools, simulated faithfully so
// the exact commands you would type on a real Linux box (Kali, etc.) work here
// against the simulated zips. Nothing runs a real shell or real crypto — a word
// "cracks" a zip only when it equals that archive's stored password.
//
// Tools:
//   fcrackzip -u -D -p LIST FILE.zip   dictionary attack on a password zip
//   crunch MIN MAX [charset] [-t pat] [-o FILE]   generate a wordlist
//   cupp -i                            build a wordlist from someone's details
//
// Plugged into shell.js through the same `api` the other commands use.

import { parentOf } from './path.js';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGIT = '0123456789';
const SYMBOL = '!@#$%^&*()-_+=';
const MAX_WORDS = 500000; // safety cap so a huge crunch can't hang the page

/** Lines of a wordlist file: trimmed, blank lines dropped. */
function wordsOf(text) {
  return text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.length);
}

/** Capitalisation variants cupp tries for a base word: lower and Title case. */
function caseVariants(raw) {
  if (!raw) return [];
  const w = raw.trim();
  if (!w) return [];
  const lower = w.toLowerCase();
  const title = lower[0].toUpperCase() + lower.slice(1);
  return [...new Set([lower, title])];
}

/** Leet-speak substitution, like cupp's leet mode (a->4, e->3, i->1, o->0, s->5, t->7). */
const LEET = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
const leetify = (w) => w.replace(/[aeiost]/gi, (c) => LEET[c.toLowerCase()] || c);

/**
 * Build a profile-based wordlist, the way `cupp -i` does: names, nickname, pet
 * and company, combined with dates and (optionally) numbers, symbols and leet.
 * Exported so the tests and lessons can predict what it produces.
 */
export function profileWordlist(profile, { special = false, numbers = false, leet = false } = {}) {
  const bases = [];
  for (const raw of [profile.first, profile.surname, profile.nick, profile.pet, profile.company]) {
    bases.push(...caseVariants(raw));
  }
  // first+surname, like "JohnSmith"
  for (const a of caseVariants(profile.first)) for (const b of caseVariants(profile.surname)) bases.push(a + b);
  const uniqBases = [...new Set(bases)].filter(Boolean);

  // numbers pulled from a DDMMYYYY (or 4-digit year) birthdate
  const nums = [];
  const bd = String(profile.birth || '').replace(/\D/g, '');
  if (bd.length === 8) {
    const dd = bd.slice(0, 2), mm = bd.slice(2, 4), yy = bd.slice(6, 8), yr = bd.slice(4, 8);
    nums.push(yr, yy, dd + mm, dd, mm, bd);
  } else if (/^\d{4}$/.test(bd)) {
    nums.push(bd, bd.slice(2));
  }
  const uniqNums = [...new Set(nums)].filter(Boolean);
  const suffixes = ['!', '@', '#', '$', '.', '_', '?', '123', '1234'];

  const out = new Set();
  const add = (w) => { if (w && out.size < MAX_WORDS) out.add(w); };
  for (const b of uniqBases) {
    add(b);
    // base + date parts (this is what makes Pet+Year, e.g. "Bruno1996")
    for (const n of uniqNums) { add(b + n); add(n + b); }
    if (numbers) for (let i = 0; i <= 99; i++) { add(b + i); add(b + String(i).padStart(2, '0')); }
    if (special) for (const s of suffixes) { add(b + s); for (const n of uniqNums) add(b + n + s); }
    if (leet) { add(leetify(b)); for (const n of uniqNums) add(leetify(b) + n); }
  }
  return [...out];
}

/** Expand a crunch -t pattern: @ lower, , upper, % digit, ^ symbol, else literal. */
function expandPattern(pat) {
  const sets = [...pat].map((ch) => (ch === '@' ? LOWER : ch === ',' ? UPPER : ch === '%' ? DIGIT : ch === '^' ? SYMBOL : ch));
  let total = 1;
  for (const s of sets) total *= s.length;
  if (total > MAX_WORDS) return null;
  let words = [''];
  for (const s of sets) {
    const next = [];
    for (const prefix of words) for (const ch of s) next.push(prefix + ch);
    words = next;
  }
  return words;
}

/** Expand a plain charset over lengths min..max (crunch MIN MAX CHARSET). */
function expandCharset(charset, min, max) {
  let total = 0;
  for (let len = min; len <= max; len++) total += Math.pow(charset.length, len);
  if (total > MAX_WORDS) return null;
  const words = [];
  const build = (prefix, len) => {
    if (len === 0) { words.push(prefix); return; }
    for (const ch of charset) build(prefix + ch, len - 1);
  };
  for (let len = min; len <= max; len++) build('', len);
  return words;
}

export function crackCommands(api) {
  const { fs, line, err, fail, lookup, record } = api;
  const dim = (t) => line(t, 'dim');

  function writeList(name, words) {
    const { path } = lookup(name);
    const parent = fs.get(parentOf(path));
    if (!parent || parent.type !== 'dir') return { error: `No such file or directory` };
    const body = words.join('\n') + (words.length ? '\n' : '');
    const { created } = fs.writeFile(path, body);
    if (created) record.created(path); else record.modified(path);
    return { path };
  }

  return {
    // fcrackzip -u -D -p LIST FILE.zip  — try every word in LIST as the password.
    fcrackzip(args) {
      let useUnzip = false, dict = false, listArg = null, zipArg = null, verbose = false;
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-u' || a === '--use-unzip') useUnzip = true;
        else if (a === '-D' || a === '--dictionary') dict = true;
        else if (a === '-v' || a === '--verbose') verbose = true;
        else if (a === '-p' || a === '--init-password') { listArg = args[++i]; if (listArg === undefined) return fail('fcrackzip', 'usage', null, 'fcrackzip: -p needs a wordlist file after it'); }
        else if (a === '-b' || a === '--brute-force' || a === '-c' || a === '-l') return fail('fcrackzip', 'unavailable', null, 'fcrackzip: brute-force mode is not available on this training machine. Use a wordlist: fcrackzip -u -D -p LIST FILE.zip');
        else if (a.startsWith('-') && a.length > 1) return fail('fcrackzip', 'unavailable', null, `fcrackzip: the ${a} option is not available on this training machine (try fcrackzip -u -D -p LIST FILE.zip)`);
        else zipArg = zipArg === null ? a : zipArg;
      }
      if (!zipArg) return fail('fcrackzip', 'usage', null, 'usage: fcrackzip -u -D -p wordlist.txt file.zip');
      if (!dict || !listArg) return fail('fcrackzip', 'usage', null, 'fcrackzip: on this training machine, use dictionary mode: fcrackzip -u -D -p wordlist.txt file.zip');
      const { path: zipPath, node: zipNode } = lookup(zipArg);
      if (!zipNode || zipNode.type !== 'file') return fail('fcrackzip', 'not-found', zipPath, `fcrackzip: can't open ${zipArg}: No such file or directory`);
      if (!zipNode.archive) return fail('fcrackzip', 'not-zip', zipPath, `fcrackzip: ${zipArg}: not a zip file`);
      const { path: listPath, node: listNode } = lookup(listArg);
      if (!listNode || listNode.type !== 'file') return fail('fcrackzip', 'not-found', listPath, `fcrackzip: can't open dictionary ${listArg}: No such file or directory`);
      const password = zipNode.archive.password;
      if (!password) {
        return { out: [line(`PASSWORD FOUND!!!!: pw == `, 'ok'), dim(`(${zipArg} is not password protected — just unzip it)`)], event: { type: 'fcrackzip', zip: zipPath, found: '', tried: 0 } };
      }
      const list = wordsOf(listNode.content);
      let tried = 0;
      for (const w of list) {
        tried++;
        if (w === password) {
          const out = [];
          if (verbose) out.push(dim(`found file in ${zipArg}, checking ${tried} candidate${tried === 1 ? '' : 's'}`));
          out.push(line(`PASSWORD FOUND!!!!: pw == ${w}`, 'ok'));
          return { out, event: { type: 'fcrackzip', zip: zipPath, found: w, tried, list: listPath } };
        }
      }
      return { out: [dim(`checked ${tried} password${tried === 1 ? '' : 's'}, none worked. Try a bigger or more targeted wordlist.`)], event: { type: 'fcrackzip', zip: zipPath, found: null, tried, list: listPath } };
    },

    // crunch MIN MAX [charset] [-t pattern] [-o FILE]
    crunch(args) {
      const rest = []; let pattern = null, outArg = null;
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-t') { pattern = args[++i]; if (pattern === undefined) return fail('crunch', 'usage', null, 'crunch: -t needs a pattern after it'); }
        else if (a === '-o') { outArg = args[++i]; if (outArg === undefined) return fail('crunch', 'usage', null, 'crunch: -o needs a file name after it'); }
        else if (/^-[a-z]$/i.test(a)) return fail('crunch', 'unavailable', null, `crunch: the ${a} option is not available on this training machine (try crunch MIN MAX charset, or crunch MIN MAX -t pattern -o FILE)`);
        else rest.push(a);
      }
      const min = Number(rest[0]), max = Number(rest[1]);
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
        return fail('crunch', 'usage', null, 'usage: crunch MIN MAX [charset] [-t pattern] [-o file]  (MIN/MAX are word lengths)');
      }
      let words;
      if (pattern) {
        if (pattern.length !== min || pattern.length !== max) return fail('crunch', 'usage', null, `crunch: with -t, MIN and MAX must both equal the pattern length (${pattern.length})`);
        words = expandPattern(pattern);
      } else {
        const charset = rest[2];
        if (!charset) return fail('crunch', 'usage', null, 'crunch: give a charset (e.g. crunch 4 4 abc123) or a pattern (e.g. crunch 6 6 -t rex%%%)');
        words = expandCharset(charset, min, max);
      }
      if (!words) return fail('crunch', 'too-many', null, `crunch: that would generate too many words for this training machine (limit ${MAX_WORDS.toLocaleString()}). Shorten the length, trim the charset, or use -t.`);
      const bytes = words.reduce((s, w) => s + w.length + 1, 0);
      const info = [
        dim(`Crunch will now generate the following amount of data: ${bytes} bytes`),
        dim(`Crunch will now generate the following number of lines: ${words.length}`),
      ];
      if (outArg) {
        const w = writeList(outArg, words);
        if (w.error) return fail('crunch', 'not-found', null, `crunch: cannot open ${outArg}: ${w.error}`);
        return { out: [...info, dim(`crunch: 100% completed, wrote ${words.length} words to ${outArg}`)], event: { type: 'crunch', count: words.length, out: w.path, pattern } };
      }
      return { out: [...info, ...words.map((w) => line(w, 'content'))], event: { type: 'crunch', count: words.length, out: null, pattern } };
    },

    // cupp -i  — interactive profile questions, then a wordlist named after the person.
    cupp(args) {
      if (args.includes('-i') || args.includes('--interactive')) return cuppInteractive();
      if (args.length === 0) return fail('cupp', 'usage', null, 'cupp: run it interactively with  cupp -i');
      return fail('cupp', 'unavailable', null, `cupp: on this training machine only interactive mode works. Run  cupp -i`);
    },
  };

  function cuppInteractive() {
    const banner = [
      dim('   ___________   /  cupp.py!                 # Common'),
      dim('  (|   ~  ~  |)  \\  User Passwords Profiler'),
      line('[+] Insert the information about the victim to make a dictionary', 'dim'),
      line('[+] If you don\'t know all the info, just hit enter when asked.', 'dim'),
    ];
    const profile = {};
    const ask = (label, field, next) => api.ask({
      label, secret: false, command: 'cupp',
      event: { type: 'cupp-prompt', field },
      resume: (text) => { profile[field] = text.trim(); return next(); },
    });
    const askYN = (label, field, next) => api.ask({
      label, secret: false, command: 'cupp',
      event: { type: 'cupp-prompt', field },
      resume: (text) => { profile[field] = /^y(es)?$/i.test(text.trim()); return next(); },
    });
    const first = () => ask('> First Name: ', 'first', q2);
    const q2 = () => ask('> Surname: ', 'surname', q3);
    const q3 = () => ask('> Nickname: ', 'nick', q4);
    const q4 = () => ask('> Birthdate (DDMMYYYY): ', 'birth', q5);
    const q5 = () => ask("> Pet's name: ", 'pet', q6);
    const q6 = () => ask('> Company name: ', 'company', q7);
    const q7 = () => askYN('> Add special chars at the end of words? Y/[N]: ', 'special', q8);
    const q8 = () => askYN('> Add some random numbers at the end of words? Y/[N]: ', 'numbers', q9);
    const q9 = () => askYN('> Leet mode? (i.e. leet = 1337) Y/[N]: ', 'leet', finishCupp);

    const start = first();
    return { out: [...banner, ...start.out], event: start.event };

    function finishCupp() {
      const words = profileWordlist(profile, profile);
      const name = (profile.first || 'wordlist').toLowerCase().replace(/[^a-z0-9]/g, '') || 'wordlist';
      const file = `${name}.txt`;
      const w = writeList(file, words);
      if (w.error) return fail('cupp', 'not-found', null, `cupp: cannot write ${file}: ${w.error}`);
      return {
        out: [
          line('[+] Now making a dictionary...', 'dim'),
          line('[+] Sorting list and removing duplicates...', 'dim'),
          line(`[+] Saving dictionary to `, 'ok').concat({ t: file, c: 'file' }, { t: `, counting ${words.length} words.`, c: 'ok' }),
          line(`[+] Now use it with a cracker, e.g.  fcrackzip -u -D -p ${file} FILE.zip`, 'dim'),
        ],
        event: { type: 'cupp', out: w.path, count: words.length, file },
      };
    }
  }
}

/** New real commands worth naming honestly if a learner tries them. */
export const CRACK_NOT_YET = ['john', 'zip2john', 'hashcat', 'hydra', 'johnny'];
