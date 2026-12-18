// Lesson 7 — The Locked Backup. Build a wordlist by hand with echo and
// redirection, then recover a forgotten zip password with a real tool
// (fcrackzip) and open the archive.

const HOME = '/home/sam';
const WORDS = `${HOME}/words.txt`;
const ZIP = `${HOME}/backup.zip`;

export const story = [
  'You locked a backup months ago and forgot the password.',
  'You never write passwords down — but you always reuse a few favourites.',
  'List them, and let a tool try each one.',
];
export const say = 'Here is a problem everyone has had. You locked an archive, and you have forgotten the password. But you only ever use a handful of favourite words. In this lesson you will write those words into a list, and a real tool will try every one until it opens the backup.';

export const steps = [
  {
    id: 'remember', mode: 'recall', title: 'Your usual passwords',
    body: ['Read <b>reminder.txt</b> — the words you tend to reuse.'],
    expect: HOME,
    done: (e) => e.type === 'cat' && e.files.some((f) => f.path === `${HOME}/reminder.txt`),
    success: () => 'Five candidates. One of them should open the backup — you just have to try each.',
    say: 'Start by reading reminder dot T X T. It lists the passwords you tend to reuse.',
    sayDone: 'Five candidates. One of them should be the password. Now you will turn them into a list a tool can read.',
    hints: ['Print reminder.txt.', 'The file-reading command from Lesson 1.', 'Type <code>cat reminder.txt</code>.'],
  },
  {
    id: 'start', mode: 'learn', title: 'Start the wordlist',
    body: ['A <b>wordlist</b> is just a text file, one password per line.', 'Put the first word in a new file called <b>words.txt</b>.'],
    command: { cmd: 'echo password > words.txt', name: 'create', what: 'Writes one line into words.txt (> creates the file, replacing anything already there).' },
    expect: HOME,
    done: (e) => e.type === 'echo' && e.redirect && e.redirect.path === WORDS,
    success: () => 'One word, one line. <code>&gt;</code> created the file.',
    remember: ['echo WORD > file.txt', 'start a list'],
    say: 'A wordlist is nothing special: a plain text file, one password per line. Make it. Echo the word password, then a single greater-than sign, then words dot T X T.',
    sayDone: 'That created words dot T X T with one line in it. The single greater-than sign writes a fresh file.',
    hints: ['Write the word "password" into words.txt.', 'echo the word, then > , then the file name.', 'Type <code>echo password &gt; words.txt</code>.'],
  },
  {
    id: 'append', mode: 'learn', title: 'Add more words',
    body: ['Add the next word with <b>&gt;&gt;</b>, which appends instead of replacing.'],
    command: { cmd: 'echo letmein >> words.txt', name: 'append', what: 'Adds a line to the end of words.txt. Two > signs append; one would wipe the file.' },
    expect: HOME,
    done: (e) => e.type === 'echo' && e.redirect && e.redirect.path === WORDS && e.redirect.append,
    success: () => 'Two lines now. <code>&gt;&gt;</code> keeps what was there; a single <code>&gt;</code> would have wiped it.',
    remember: ['echo WORD >> file.txt', 'add a line'],
    say: 'Add the next word. This time use two greater-than signs. Two means add to the end. Echo letmein, then two greater-than signs, then words dot T X T.',
    sayDone: 'Two lines now. Remember the difference: two greater-than signs add a line, one on its own would wipe the file.',
    hints: ['Append "letmein" to words.txt.', 'Use >> (two signs) so you keep the first word.', 'Type <code>echo letmein &gt;&gt; words.txt</code>.'],
  },
  {
    id: 'finish', mode: 'recall', title: 'Finish the list',
    body: ['Append the remaining three words from <b>reminder.txt</b> — <b>sunshine</b>, <b>dragon</b>, <b>football</b> — each on its own line.'],
    expect: HOME,
    done: (e, v, fs) => {
      const f = fs && fs.get(WORDS);
      if (!f) return false;
      const lines = f.content.split('\n').map((l) => l.trim()).filter(Boolean);
      return lines.length >= 5 && lines.includes('sunshine');
    },
    success: () => 'Five words, five lines. That is a wordlist.',
    say: 'Now add the other three, each with two greater-than signs: sunshine, then dragon, then football. One command for each.',
    sayDone: 'Five words, five lines. That is a complete wordlist, built by hand.',
    hints: ['Append the last three words, one echo each.', 'Each line is  echo WORD &gt;&gt; words.txt .', 'Type <code>echo sunshine &gt;&gt; words.txt</code>, then dragon, then football.'],
  },
  {
    id: 'check', mode: 'recall', title: 'Look at your list',
    body: ['Print <b>words.txt</b> to check all five words are there.'],
    expect: HOME,
    done: (e) => e.type === 'cat' && e.files.some((f) => f.path === WORDS),
    success: () => 'Good. Now hand this list to the cracker.',
    say: 'Before cracking, look at the list. Cat words dot T X T.',
    sayDone: 'All five are there. Time to let a tool try them against the backup.',
    hints: ['Print words.txt.', 'cat the file.', 'Type <code>cat words.txt</code>.'],
  },
  {
    id: 'crack', mode: 'learn', title: 'Crack the zip',
    body: [
      'Run the real tool <b>fcrackzip</b> against <b>backup.zip</b>.',
      '<code>-u</code> tests each guess by actually trying to unzip, <code>-D</code> means dictionary mode, <code>-p</code> gives it your wordlist.',
    ],
    command: { cmd: 'fcrackzip -u -D -p words.txt backup.zip', name: 'crack', what: 'Tries every word in words.txt as the zip password and reports the one that works.' },
    expect: HOME,
    done: (e) => e.type === 'fcrackzip' && !!e.found,
    success: () => 'Found it: <code>PASSWORD FOUND!!!!: pw == sunshine</code>. The tool tried each line until one opened the archive.',
    remember: ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'],
    say: 'Now the real tool. Type F C R A C K zip, dash U, dash D, dash P, then words dot T X T, then backup dot zip. Dash U tries to unzip with each guess, dash D is dictionary mode, dash P is your password list.',
    sayDone: 'Password found: sunshine. The tool simply tried every line in your list until one opened the archive.',
    hints: ['Run fcrackzip in dictionary mode against backup.zip.', 'fcrackzip -u -D -p LIST FILE.zip', 'Type <code>fcrackzip -u -D -p words.txt backup.zip</code>.'],
  },
  {
    id: 'open', mode: 'learn', title: 'Open the backup',
    body: ['Now unzip it with the password you recovered.'],
    command: { cmd: 'unzip -P sunshine backup.zip', name: 'unzip', what: 'Extracts the archive using the password after -P.' },
    expect: HOME,
    done: (e) => e.type === 'unzip' && e.path === ZIP,
    success: () => 'Backup open. Your files are back — and now you know how a weak password falls.',
    remember: ['unzip -P PASSWORD FILE.zip', 'unzip with password'],
    say: 'Open it. Unzip, dash capital P, then sunshine, then backup dot zip.',
    sayDone: 'Backup recovered. You just saw why short, common passwords do not protect anything: a list of five words was enough.',
    hints: ['Unzip backup.zip with the recovered password.', 'unzip -P PASSWORD FILE.zip', 'Type <code>unzip -P sunshine backup.zip</code>.'],
  },
];

export const finale = {
  title: 'Lesson 7 complete.',
  body: 'A wordlist is a plain text file. fcrackzip tries each line until one opens the zip. Common words fall in seconds.',
  recap: [['echo WORD > file', 'start a list'], ['echo WORD >> file', 'add a line'], ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'], ['unzip -P PASSWORD FILE.zip', 'unzip with password']],
  say: 'Lesson seven complete. You built a wordlist by hand and cracked a zip with it. Next, you will learn to build far bigger, smarter lists automatically.',
};
