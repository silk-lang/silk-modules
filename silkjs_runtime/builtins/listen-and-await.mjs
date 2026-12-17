// Top-level await while a server socket is open: a wait for the next timer that ends with no
// event ready is not "no scheduled work". listen() without a host falls back to 0.0.0.0 where
// IPv6 is unavailable. An unhandled 'error' event throws. Startup functions stringify.
import net from 'node:net';
import { EventEmitter } from 'node:events';
const server = net.createServer(socket => socket.end());
await new Promise(resolve => server.listen(0, resolve));
const client = net.connect(server.address().port);
for (let i = 0; i < 3; i++) await new Promise(resolve => setTimeout(resolve, 16));
client.destroy(); server.close();
let code;
try { new EventEmitter().emit('error', 'boom'); } catch (error) { code = error.code; }
if (code !== 'ERR_UNHANDLED_ERROR') throw new Error('unhandled error event did not throw');
if (!String(setTimeout).startsWith('function setTimeout(')) throw new Error('String(setTimeout) ' + String(setTimeout));
console.log('listen and await passed');
