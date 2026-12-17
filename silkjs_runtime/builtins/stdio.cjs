// process.stdin/stdout/stderr over pipes, files and /dev/null (see process_tests.sh).
const tty = require('tty');
const mode = process.argv[2];
if (mode === 'kinds') {
  const out = process.stdout, err = process.stderr;
  console.log([out.constructor.name, err.constructor.name, process.stdin.constructor.name,
    out.fd, err.fd, process.stdin.fd, out.isTTY, tty.isatty(0), tty.isatty(1), tty.isatty(-1),
    tty.isatty(1.5), typeof tty.ReadStream, typeof tty.WriteStream].join(' '));
} else if (mode === 'lines') {
  const rl = require('readline').createInterface({ input: process.stdin });
  const lines = [];
  rl.on('line', line => lines.push(line));
  rl.on('close', () => console.log(lines.join('|')));
} else if (mode === 'sync') {
  process.stdout.write(require('fs').readFileSync(0, 'utf8').toUpperCase());
} else if (mode === 'order') {
  process.stdout.write('a');
  console.log('b');
  process.stdout.write(Buffer.from('c'), () => process.stdout.write('e\n'));
  process.stdout.write('d', 'latin1');
} else if (mode === 'intercept') {
  const seen = [];
  const write = process.stdout.write;
  process.stdout.write = (chunk) => { seen.push(String(chunk)); return true; };
  console.log('hidden', 1);
  process.stdout.write = write;
  console.log(JSON.stringify(seen));
}
