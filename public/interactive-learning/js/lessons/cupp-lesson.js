// Lesson 8 — Targeted Wordlists with cupp. An authorized password-strength
// test: turn a person's public details into a wordlist and show how a password
// built from your own life is no protection at all.

const HOME = '/home/tester';
const ZIP = `${HOME}/report.zip`;
const LIST = `${HOME}/daniel.txt`;

export const story = [
  'A client hired you to prove their staff pick guessable passwords.',
  'Manager Daniel Carter locked a report with a personal password.',
  'Everything you know about him is public. Turn it into a wordlist.',
];
export const say = 'A five-word list works on lazy passwords. But most people think they are clever: they use a pet, a birthday, a nickname. In this lesson you turn a person\'s own details into a wordlist automatically, with a tool called cupp, and show that a personal password is no password at all. This is an authorized test, with the client\'s consent.';

export const steps = [
  {
    id: 'dossier', mode: 'recall', title: 'The target\'s details',
    body: ['Read <b>dossier.txt</b> — Daniel Carter\'s public information.'],
    expect: HOME,
    done: (e) => e.type === 'cat' && e.files.some((f) => f.path === `${HOME}/dossier.txt`),
    success: () => 'Name, nickname, birthday, pet, company. Exactly what people build passwords from.',
    say: 'Read the dossier dot T X T. It holds Daniel\'s public details: his name, nickname, birthday, his dog, his company.',
    sayDone: 'That is everything cupp needs. People build passwords out of exactly these facts.',
    hints: ['Print dossier.txt.', 'cat the file.', 'Type <code>cat dossier.txt</code>.'],
  },
  {
    id: 'profile', mode: 'learn', title: 'Build the wordlist',
    body: [
      'Run <b>cupp -i</b> (interactive). It asks for each detail; type them from the dossier.',
      'Press <b>Enter</b> to skip anything it asks that you don\'t have. Answer <b>n</b> to the final yes/no questions for now.',
    ],
    command: { cmd: 'cupp -i', name: 'profile', what: 'Asks for a person\'s details, then writes a wordlist combining their name, pet, birthday and more.' },
    expect: HOME,
    done: (e) => e.type === 'cupp' && e.count > 0,
    success: () => `cupp wrote <code>daniel.txt</code> — hundreds of combinations of his name, nickname, pet and birthday, including ones you would never think to type by hand.`,
    remember: ['cupp -i', 'profile → wordlist'],
    say: 'Run cupp, dash I, for interactive. It will ask one thing at a time. Enter his first name Daniel, surname Carter, nickname danny, birthdate two three zero five two zero zero one, his dog Simba, company Hollis. If it asks anything you do not have, just press enter. For the yes or no questions at the end, answer n for now.',
    sayDone: 'cupp saved a wordlist named after him: daniel dot T X T. Hundreds of combinations of his own life, including ones no human would type out by hand.',
    hints: ['Run cupp in interactive mode.', 'The flag is -i . Answer each prompt from the dossier; Enter skips one.', 'Type <code>cupp -i</code>, then answer: Daniel, Carter, danny, 23052001, Simba, Hollis, then n, n, n.'],
  },
  {
    id: 'crack', mode: 'learn', title: 'Try it on the report',
    body: ['Feed Daniel\'s wordlist to <b>fcrackzip</b> against <b>report.zip</b>.'],
    command: { cmd: 'fcrackzip -u -D -p daniel.txt report.zip', name: 'crack', what: 'Tries every generated word against the archive.' },
    expect: HOME,
    done: (e) => e.type === 'fcrackzip' && !!e.found,
    success: () => 'Cracked: <code>Simba2001</code> — his dog\'s name and birth year. A password he thought only he would guess.',
    remember: ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'],
    say: 'Point fcrackzip at the report with his wordlist. F C R A C K zip, dash U, dash D, dash P, daniel dot T X T, report dot zip.',
    sayDone: 'Cracked. The password was Simba two thousand and one: his dog and his birth year. He was sure no one else would guess it.',
    hints: ['Crack report.zip with daniel.txt.', 'fcrackzip -u -D -p LIST FILE.zip', 'Type <code>fcrackzip -u -D -p daniel.txt report.zip</code>.'],
  },
  {
    id: 'open', mode: 'learn', title: 'Confirm the finding',
    body: ['Open the report to confirm, using the cracked password.'],
    command: { cmd: 'unzip -P Simba2001 report.zip', name: 'unzip', what: 'Extracts the report with the recovered password.' },
    expect: HOME,
    done: (e) => e.type === 'unzip' && e.path === ZIP,
    success: () => 'Open. That is your report: personal facts make guessable passwords.',
    say: 'Open it to confirm. Unzip, dash capital P, Simba two thousand and one, report dot zip.',
    sayDone: 'Confirmed. The finding for your client writes itself: never build a password from your own name, pet, or birthday.',
    hints: ['Unzip report.zip with the cracked password.', 'unzip -P PASSWORD FILE.zip', 'Type <code>unzip -P Simba2001 report.zip</code>.'],
  },
];

export const finale = {
  title: 'Lesson 8 complete.',
  body: 'cupp turns a person\'s public details into a huge, targeted wordlist. A password built from your own life is one an attacker can generate in seconds.',
  recap: [['cupp -i', 'profile → wordlist'], ['fcrackzip -u -D -p LIST FILE.zip', 'dictionary crack'], ['unzip -P PASSWORD FILE.zip', 'unzip with password']],
  say: 'Lesson eight complete. You turned someone\'s life into a wordlist and it opened their file. Next, a different tool for when you have no personal details at all: only the shape of the password.',
};
