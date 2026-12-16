'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
assert.throws(() => http.validateHeaderName('bad name'), {code:'ERR_INVALID_HTTP_TOKEN'});
assert.throws(() => http.validateHeaderValue('X-Test', 'invalid\nvalue'), {code:'ERR_INVALID_CHAR'});
const server = http.createServer((req,res) => {
  assert.equal(req.method, 'GET');
  assert.equal(req.url, '/stream?b=2');
  res.setHeader('Set-Cookie', ['one=1','two=2']);
  res.setHeader('Trailer', 'X-Checksum');
  res.write('pi');
  setImmediate(() => {
    res.addTrailers({'X-Checksum':'ok'});
    res.end('ñata');
  });
});
server.listen(0,'127.0.0.1',() => {
  http.get('http://127.0.0.1:'+server.address().port+'/stream?b=2', {agent:false}, res => {
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.headers['set-cookie'], ['one=1','two=2']);
    res.setEncoding('utf8');
    let text = '';
    res.on('data', value => { text += value; });
    res.on('end', () => {
      assert.equal(res.complete,true);
      assert.equal(text,'piñata');
      assert.equal(res.trailers['x-checksum'],'ok');
      server.close(() => console.log('HTTP chunking, trailers and header validation passed'));
    });
  }).on('error', err => { throw err; });
});
