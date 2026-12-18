// `man` (manual pages) and `display` (open an image in the GUI) for Terminal
// Academy. The pages cover every command the lessons teach, written short and
// practical. `man NAME` and `display FILE` both hand their payload to the GUI
// panel through an event; the terminal only prints a short notice.

// Each page: { summary, synopsis, options:[[flag,what]], examples:[[cmd,what]], see:[...] }
export const MAN = {
  pwd: {
    summary: 'Print the full path of the directory you are in ("print working directory").',
    synopsis: 'pwd',
    examples: [['pwd', 'Show where you are, e.g. /home/you/Documents.']],
    see: ['cd', 'ls'],
  },
  ls: {
    summary: 'List the contents of a directory.',
    synopsis: 'ls [-a] [-l] [PATH]',
    options: [['-a', 'Also show hidden entries (names starting with a dot).'], ['-l', 'Long format: one per line, with type, size and time.']],
    examples: [['ls', 'List the current directory.'], ['ls -a', 'Include hidden files.'], ['ls -l Documents', 'Long listing of Documents.']],
    see: ['cd', 'pwd', 'cat'],
  },
  cd: {
    summary: 'Change the directory you are in ("change directory").',
    synopsis: 'cd [PATH]',
    examples: [['cd Documents', 'Go into Documents.'], ['cd ..', 'Go up to the parent directory.'], ['cd ~', 'Go to your home directory.'], ['cd', 'Also goes home.']],
    see: ['pwd', 'ls'],
  },
  cat: {
    summary: 'Print the contents of a file. In this academy, a text file also opens in the viewer panel.',
    synopsis: 'cat FILE [FILE...]',
    examples: [['cat notes.txt', 'Show the file notes.txt.'], ['cat a.txt b.txt', 'Show two files in order.']],
    see: ['ls', 'head', 'tail', 'grep'],
  },
  echo: {
    summary: 'Print a line of text. With > or >> you can write it into a file.',
    synopsis: 'echo TEXT [> FILE | >> FILE]',
    examples: [['echo hello', 'Print hello.'], ['echo hello > note.txt', 'Write hello into note.txt (replacing it).'], ['echo more >> note.txt', 'Add a line to the end of note.txt.']],
    see: ['cat'],
  },
  mkdir: {
    summary: 'Make a new, empty directory.',
    synopsis: 'mkdir [-p] NAME',
    options: [['-p', 'Make parent directories as needed, and do not error if it exists.']],
    examples: [['mkdir photos', 'Create a directory called photos.'], ['mkdir -p a/b/c', 'Create a, then b inside it, then c.']],
    see: ['rmdir', 'rm', 'touch'],
  },
  touch: {
    summary: 'Create an empty file, or update a file\'s timestamp.',
    synopsis: 'touch FILE',
    examples: [['touch todo.txt', 'Create an empty todo.txt.']],
    see: ['echo', 'rm'],
  },
  rm: {
    summary: 'Remove (delete) files. With -r, remove directories and everything in them.',
    synopsis: 'rm [-r] [-f] FILE...',
    options: [['-r', 'Recursive: delete a directory and its contents.'], ['-f', 'Force: do not complain about missing files.']],
    examples: [['rm junk.tmp', 'Delete a file.'], ['rm -r old_stuff', 'Delete a directory and all it holds.']],
    see: ['rmdir', 'mkdir'],
  },
  rmdir: {
    summary: 'Remove an empty directory. Use rm -r for one that still has contents.',
    synopsis: 'rmdir NAME',
    examples: [['rmdir empty_box', 'Delete the directory empty_box (only if empty).']],
    see: ['rm', 'mkdir'],
  },
  cp: {
    summary: 'Copy a file. With -r, copy a directory and everything in it.',
    synopsis: 'cp [-r] SOURCE DEST',
    options: [['-r', 'Recursive: copy a directory and its contents.']],
    examples: [['cp report.txt report_backup.txt', 'Copy a file to a new name.'], ['cp -r photos photos_backup', 'Copy a whole directory.']],
    see: ['mv'],
  },
  mv: {
    summary: 'Move a file or directory, or rename it (moving to a new name in the same place).',
    synopsis: 'mv SOURCE DEST',
    examples: [['mv beach.jpg photos/', 'Move beach.jpg into photos.'], ['mv draft.txt report.txt', 'Rename draft.txt to report.txt.']],
    see: ['cp'],
  },
  head: {
    summary: 'Show the first lines of a file (the top).',
    synopsis: 'head [-n N] FILE',
    options: [['-n N', 'Show the first N lines (default 10).']],
    examples: [['head app.log', 'First 10 lines.'], ['head -n 5 app.log', 'First 5 lines.']],
    see: ['tail', 'cat', 'wc'],
  },
  tail: {
    summary: 'Show the last lines of a file (the bottom).',
    synopsis: 'tail [-n N] FILE',
    options: [['-n N', 'Show the last N lines (default 10).']],
    examples: [['tail app.log', 'Last 10 lines.'], ['tail -n 5 app.log', 'Last 5 lines.']],
    see: ['head', 'cat'],
  },
  wc: {
    summary: 'Count lines, words and characters ("word count").',
    synopsis: 'wc [-l] [-w] [-c] FILE',
    options: [['-l', 'Count lines only.'], ['-w', 'Count words only.'], ['-c', 'Count characters only.']],
    examples: [['wc -l app.log', 'How many lines are in app.log.'], ['grep ERROR app.log | wc -l', 'Count the matching lines.']],
    see: ['grep', 'head'],
  },
  grep: {
    summary: 'Search for lines that contain a pattern.',
    synopsis: 'grep [-i] [-n] [-v] [-c] PATTERN FILE',
    options: [['-i', 'Ignore case.'], ['-n', 'Show line numbers.'], ['-v', 'Show lines that do NOT match.'], ['-c', 'Count matching lines.'], ['-r', 'Search a whole directory.']],
    examples: [['grep ERROR app.log', 'Lines containing ERROR.'], ['grep -i disk app.log', 'Case-insensitive search for disk.']],
    see: ['find', 'wc', 'cat'],
  },
  find: {
    summary: 'Find files and directories by name, anywhere under a path.',
    synopsis: 'find PATH -name PATTERN',
    options: [['-name', 'Match the name (use quotes for wildcards, e.g. "*.conf").'], ['-iname', 'Like -name, ignoring case.'], ['-type f|d', 'Only files (f) or directories (d).']],
    examples: [['find ~ -name "*.conf"', 'Every .conf file under your home.'], ['find . -type d', 'Every directory below here.']],
    see: ['grep', 'ls'],
  },
  history: {
    summary: 'Show the commands you have typed this session.',
    synopsis: 'history',
    examples: [['history', 'List your recent commands, numbered.']],
    see: [],
  },
  base64: {
    summary: 'Encode or decode Base64. Encoding is not secret — anyone can decode it.',
    synopsis: 'base64 [-d] [FILE]',
    options: [['-d', 'Decode instead of encode.']],
    examples: [['echo hello | base64', 'Encode the word hello.'], ['base64 -d message.b64', 'Decode a Base64 file.']],
    see: ['gpg', 'sha256sum'],
  },
  sha256sum: {
    summary: 'Make or check a file\'s SHA-256 fingerprint (hash). Change one byte and it changes completely.',
    synopsis: 'sha256sum [-c] FILE',
    options: [['-c', 'Check files against a list of known fingerprints.']],
    examples: [['sha256sum installer.sh', 'Print the fingerprint.'], ['sha256sum -c installer.sha256', 'Verify against the published fingerprint.']],
    see: ['base64', 'gpg'],
  },
  gpg: {
    summary: 'Encrypt and decrypt files with a passphrase. Unlike Base64, this really is secret.',
    synopsis: 'gpg -c FILE   |   gpg -d FILE.gpg',
    options: [['-c', 'Encrypt with a passphrase (symmetric). Writes FILE.gpg.'], ['-d', 'Decrypt. Asks for the passphrase.'], ['-o FILE', 'Write the output to FILE.']],
    examples: [['gpg -c diary.txt', 'Lock diary.txt into diary.txt.gpg.'], ['gpg -d vault.txt.gpg', 'Unlock an encrypted file.']],
    see: ['base64', 'sha256sum'],
  },
  unzip: {
    summary: 'Extract a .zip archive, or list what is inside it.',
    synopsis: 'unzip [-l] [-P PASSWORD] FILE.zip',
    options: [['-l', 'List the contents without extracting.'], ['-P PASSWORD', 'Give the password for a locked archive.']],
    examples: [['unzip -l parcel.zip', 'See what is inside.'], ['unzip parcel.zip', 'Extract it here.'], ['unzip -P hunter2 locked.zip', 'Extract a password-protected archive.']],
    see: ['fcrackzip', 'cat'],
  },
  whoami: { summary: 'Print the name of the current user.', synopsis: 'whoami', examples: [['whoami', 'Show who you are logged in as.']], see: ['hostname'] },
  hostname: { summary: 'Print the name of this machine.', synopsis: 'hostname', examples: [['hostname', 'Show the machine name.']], see: ['whoami'] },
  date: { summary: 'Print the current date and time.', synopsis: 'date', examples: [['date', 'Show the date and time.']], see: [] },
  display: {
    summary: 'Open an image file and show it in the viewer panel.',
    synopsis: 'display FILE',
    examples: [['display photo.jpg', 'Open photo.jpg in the panel.']],
    see: ['cat', 'ls'],
  },
  fcrackzip: {
    summary: 'Recover a zip password by trying every word in a wordlist (a dictionary attack).',
    synopsis: 'fcrackzip -u -D -p WORDLIST FILE.zip',
    options: [['-u', 'Check each guess by actually trying to unzip.'], ['-D', 'Dictionary mode (try each line of a wordlist).'], ['-p WORDLIST', 'The wordlist file to read guesses from.']],
    examples: [['fcrackzip -u -D -p words.txt backup.zip', 'Try every word in words.txt against backup.zip.']],
    see: ['crunch', 'cupp', 'unzip'],
  },
  crunch: {
    summary: 'Generate a wordlist of every string of a given length or shape.',
    synopsis: 'crunch MIN MAX [CHARSET] [-t PATTERN] [-o FILE]',
    options: [['MIN MAX', 'Shortest and longest word length.'], ['CHARSET', 'The characters to use, e.g. abc123.'], ['-t PATTERN', 'A template: @ = lowercase, , = uppercase, % = digit, ^ = symbol.'], ['-o FILE', 'Write the list to a file.']],
    examples: [['crunch 1 2 ab', 'a b aa ab ba bb.'], ['crunch 6 6 -t node%% -o list.txt', 'node00 … node99, saved to list.txt.']],
    see: ['fcrackzip', 'cupp'],
  },
  cupp: {
    summary: 'Build a wordlist from a person\'s details (name, nickname, pet, birthday). An authorized-testing tool.',
    synopsis: 'cupp -i',
    options: [['-i', 'Interactive: ask for each detail, then write NAME.txt.']],
    examples: [['cupp -i', 'Answer the questions; it saves a wordlist named after the person.']],
    see: ['fcrackzip', 'crunch'],
  },
  man: {
    summary: 'Show the manual page for a command.',
    synopsis: 'man COMMAND',
    examples: [['man ls', 'Read the manual for ls.'], ['man', 'List the commands with manual pages.']],
    see: ['help'],
  },
};

export const MAN_NAMES = Object.keys(MAN).sort();

export function uiCommands(api) {
  const { line, fail, lookup } = api;
  const dim = (t) => line(t, 'dim');
  return {
    man(args) {
      const name = args.find((a) => !a.startsWith('-'));
      if (!name) {
        return { out: [dim('What manual page do you want?'), line(`Pages available:  ${MAN_NAMES.join('  ')}`, 'content'), dim('Try, for example:  man ls')], event: { type: 'man', name: null, list: MAN_NAMES } };
      }
      const page = MAN[name];
      if (!page) return fail('man', 'not-found', null, `No manual entry for ${name}`);
      return { out: [dim(`${name}(1) — ${page.summary}`), dim('(shown in the panel — press Esc to close)')], event: { type: 'man', name, page } };
    },

    display(args) {
      const file = args.find((a) => !a.startsWith('-'));
      if (!file) return fail('display', 'usage', null, 'usage: display FILE  (opens an image in the viewer)');
      const { path, node } = lookup(file);
      if (!node || node.type !== 'file') return fail('display', 'not-found', path, `display: unable to open image '${file}': No such file or directory`);
      if (!node.image) return fail('display', 'not-image', path, `display: ${file} is not an image file`);
      return { out: [dim(`opening ${file} …`)], event: { type: 'image', path, image: node.image, name: file } };
    },
  };
}
