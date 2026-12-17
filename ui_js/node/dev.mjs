// The host side of the @silkui/vite development server (`--dev <port>`).
// The server sends lines of at most 256 KiB: `b` carries the bootstrap
// script and `m` a hot-channel message, with `+` marking a continued frame
// and `.` the last one. The realm answers with one JSON message per line.
// A full reload exits with 75 so the launcher starts a new realm and tree,
// which connects again and receives the bootstrap again.
import net from 'node:net';

export const RELOAD = 75;

export function connect(port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let started = false, pending = '', message = '';
    socket.setNoDelay(true);
    socket.setEncoding('utf8');
    const trace = process.env.SILK_UI_DEV_TRACE ? (dir, text) => process.stderr.write(dir + ' ' + text.slice(0, 200) + '\n') : () => {};
    __ui.devSend = line => { trace('>', line); socket.write(line + '\n'); };
    __ui.devReload = () => {
      process.stderr.write('reloaded\n');
      __ui.flush();
      process.exit(RELOAD);
    };
    socket.on('error', error => {
      if (!started) reject(new Error('dev: could not connect to the development server: ' + error.message));
    });
    socket.on('close', () => {
      if (started) process.stderr.write('dev: the development server closed the connection\n');
    });
    socket.on('data', text => {
      pending += text;
      let end;
      while ((end = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        if (line.length < 2) continue;
        message += line.slice(2);
        if (line[1] === '+') continue;
        const whole = message;
        message = '';
        if (line[0] === 'b') {
          started = true;
          trace('b', whole);
          let done;
          try {
            // Global scope, as the engine hosts run it.
            done = (0, eval)(JSON.parse(whole));
          } catch (error) {
            reject(error);
            return;
          }
          Promise.resolve(done).then(() => { __ui.flush(); resolve(); }, reject);
        } else {
          trace('<', whole);
          __ui.devMessage?.(whole);
          __ui.flush();
        }
      }
    });
  });
}
