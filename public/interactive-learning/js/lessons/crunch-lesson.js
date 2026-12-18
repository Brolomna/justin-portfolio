// Lesson 9 — Brute Force with crunch. When you know the SHAPE of a password
// but not the words, crunch generates every candidate that fits, and you try
// them all.

const HOME = '/home/tester';
const ZIP = `${HOME}/evidence.zip`;
const LIST = `${HOME}/list.txt`;

export const story = [
  'A seized archive, evidence.zip, is locked.',
  'No personal details this time — only the shape of the password.',
  'Generate every candidate of that shape, and try them all.',
];
export const say = 'Sometimes you have no personal details at all. But you know the shape of the password: how long it is, what kind of characters. When the shape is small enough, you can simply generate every possibility and try them all. The tool for that is crunch.';

export const steps = [
  {
    id: 'shape', mode: 'recall', title: 'The shape of the password',
    body: ['Read <b>note.txt</b> — the only clue you have about the password.'],
    expect: HOME,
    done: (e) => e.type === 'cat' && e.files.some((f) => f.path === `${HOME}/note.txt`),
    success: () => 'The word <b>node</b> followed by two digits: <code>node##</code>. Only 100 possibilities (00–99).',
    say: 'Read note dot T X T. It is the only clue: the password is the word node, followed by two numbers.',
    sayDone: 'So the shape is node, then two digits. That is only a hundred possibilities, from zero zero to nine nine.',
    hints: ['Print note.txt.', 'cat the file.', 'Type <code>cat note.txt</code>.'],
  },
  {
    id: 'see', mode: 'learn', title: 'See how crunch counts',
    body: [
      'First, watch what crunch does. <b>crunch MIN MAX CHARSET</b> prints every string of length MIN to MAX made from CHARSET.',
      'Try a tiny one: lengths 1 to 2 over just <b>ab</b>.',
    ],
    command: { cmd: 'crunch 1 2 ab', name: 'enumerate', what: 'Prints every combination of the characters a and b, 1 to 2 long.' },
    expect: HOME,
    done: (e) => e.type === 'crunch' && !e.out && !e.pattern,
    success: () => 'It printed <code>a b aa ab ba bb</code> — every possibility, in order. That is brute force: leave nothing out.',
    remember: ['crunch MIN MAX CHARSET', 'every combination'],
    say: 'First see how it works with a tiny example. Type crunch, one, two, then the letters a b. It prints every string one to two characters long using only a and b.',
    sayDone: 'a, b, a a, a b, b a, b b. Every possibility, in order, nothing left out. That is brute force.',
    hints: ['Run crunch over the charset "ab", lengths 1 to 2.', 'crunch MIN MAX CHARSET', 'Type <code>crunch 1 2 ab</code>.'],
  },
  {
    id: 'pattern', mode: 'learn', title: 'Match the exact shape',
    body: [
      'Use <b>-t</b> to fix a pattern: <code>%</code> means one digit, letters stay literal.',
      'So <code>node%%</code> is "node" plus two digits. Save it to a file with <b>-o</b>.',
    ],
    command: { cmd: 'crunch 6 6 -t node%% -o list.txt', name: 'generate', what: 'Builds every "node" + two-digit candidate (node00…node99) and writes them to list.txt.' },
    expect: HOME,
    done: (e) => e.type === 'crunch' && e.pattern === 'node%%' && !!e.out,
    success: () => '100 candidates in <code>list.txt</code>, from <code>node00</code> to <code>node99</code> — exactly the shape from the note.',
    remember: ['crunch 6 6 -t node%% -o FILE', 'pattern: % = digit'],
    say: 'Now match the exact shape. Length six to six, dash T for template, then node percent percent. Each percent sign is one digit. Dash O writes it to a file: list dot T X T.',
    sayDone: 'A hundred candidates, node zero zero through node nine nine, saved to list dot T X T. Exactly the shape the note described.',
    hints: ['Generate "node" + two digits into list.txt.', 'crunch 6 6 -t node%% -o list.txt  ( % is one digit )', 'Type <code>crunch 6 6 -t node%% -o list.txt</code>.'],
  },
  {
    id: 'crack', mode: 'learn', title: 'Run them all',
    body: ['Throw the whole generated list at <b>evidence.zip</b> with fcrackzip.'],
    command: { cmd: 'fcrackzip -u -D -p list.txt evidence.zip', name: 'crack', what: 'Tries all 100 generated candidates against the archive.' },
    expect: HOME,
    done: (e) => e.type === 'fcrackzip' && !!e.found,
    success: () => 'Cracked: <code>node42</code>. One of a hundred — the machine tried them faster than you could type one.',
    remember: ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'],
    say: 'Throw the whole list at the archive. F C R A C K zip, dash U, dash D, dash P, list dot T X T, evidence dot zip.',
    sayDone: 'Cracked: node forty-two. One out of a hundred, and the machine tried them all in an instant.',
    hints: ['Crack evidence.zip with list.txt.', 'fcrackzip -u -D -p LIST FILE.zip', 'Type <code>fcrackzip -u -D -p list.txt evidence.zip</code>.'],
  },
  {
    id: 'open', mode: 'learn', title: 'Open the evidence',
    body: ['Unzip it with the cracked password.'],
    command: { cmd: 'unzip -P node42 evidence.zip', name: 'unzip', what: 'Extracts the archive with the recovered password.' },
    expect: HOME,
    done: (e) => e.type === 'unzip' && e.path === ZIP,
    success: () => 'Open. Short, predictable passwords never survive brute force — the shorter the shape, the faster they fall.',
    say: 'Open it. Unzip, dash capital P, node forty-two, evidence dot zip.',
    sayDone: 'Open. The lesson of brute force: the shorter and more predictable the password, the faster it falls. Length and unpredictability are everything.',
    hints: ['Unzip evidence.zip with the cracked password.', 'unzip -P PASSWORD FILE.zip', 'Type <code>unzip -P node42 evidence.zip</code>.'],
  },
];

export const finale = {
  title: 'Lesson 9 complete.',
  body: 'crunch generates every candidate of a given shape. When the shape is small, brute force tries them all in moments. Long, unpredictable passwords are what defeat it.',
  recap: [['crunch MIN MAX CHARSET', 'every combination'], ['crunch -t node%% -o FILE', 'pattern: % = digit'], ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'], ['unzip -P PASSWORD FILE.zip', 'unzip with password']],
  say: 'Lesson nine complete. You have cracked passwords three ways now: by hand, from a person\'s life, and by brute force. The final test puts all of it together.',
};
