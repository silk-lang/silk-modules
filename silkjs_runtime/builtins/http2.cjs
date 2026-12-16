'use strict';
const assert = require('node:assert/strict');
const h2 = require('node:http2');
const packed = h2.getPackedSettings({initialWindowSize:131072});
assert.equal(h2.getUnpackedSettings(packed).initialWindowSize,131072);
const server = h2.createServer((req,res) => {
  assert.ok(req instanceof h2.Http2ServerRequest);
  assert.ok(res instanceof h2.Http2ServerResponse);
  assert.equal(req.httpVersion,'2.0');
  req.setEncoding('utf8');
  let body='';
  req.on('data',chunk => { body += chunk; });
  req.on('end',() => {
    res.writeHead(201, {'x-url':req.url});
    res.addTrailers({'x-size':String(Buffer.byteLength(body))});
    res.end(body);
  });
});
server.listen(0,'127.0.0.1',() => {
  const session=h2.connect('http://127.0.0.1:'+server.address().port);
  const req=session.request({':path':'/roundtrip',':method':'POST'});
  let reply='',trailers;
  req.on('response',headers => {
    assert.equal(headers[':status'],201);
    assert.equal(headers['x-url'],'/roundtrip');
  });
  req.on('trailers',headers => { trailers=headers; });
  req.setEncoding('utf8');
  req.on('data',chunk => { reply+=chunk; });
  req.on('end',() => {
    assert.equal(reply,'héllo');
    assert.equal(trailers['x-size'],'6');
    session.close();
    server.close(() => console.log('HTTP/2 compatibility request and trailers passed'));
  });
  req.end('héllo');
});
