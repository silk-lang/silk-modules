'use strict';
const assert = require('assert/strict');
const net = require('net');
const udp = require('node:dgram');
assert.equal(net.isIP('::1'), 6);
assert.equal(net.isIP('127.0.0.1'), 4);
assert.equal(net.isIP('127.0.00.1'), 0);
assert.equal(net.isIP('not an address'), 0);
const server = net.createServer(s => s.end('hello'));
let pending = true, turns = 0;
function repeat() {
  if (!pending) return;
  assert.ok(++turns < 10000, 'socket starved by immediates');
  setImmediate(repeat);
}
server.listen(0, '127.0.0.1', () => {
  repeat();
  const client = net.connect(server.address().port, '127.0.0.1');
  let reply = '';
  client.setEncoding('utf8');
  client.on('data', chunk => { reply += chunk; });
  client.on('end', () => {
    pending = false;
    assert.equal(reply, 'hello');
    assert.equal(client.bytesRead, 5);
    server.close(datagram);
  });
});
function datagram() {
  const listener = udp.createSocket('udp4');
  const client = udp.createSocket('udp4');
  listener.once('message', (msg, peer) => {
    assert.equal(msg.length, 0);
    assert.equal(peer.size, 0);
    assert.equal(peer.port, client.address().port);
    listener.close();
    client.close();
    console.log('Socket fairness, shutdown and zero-length UDP passed');
  });
  listener.bind(0, '127.0.0.1', () => {
    client.send(Buffer.alloc(0), listener.address().port, '127.0.0.1');
  });
}
