import { serve, Server } from 'silk:serve';
import assert from 'node:assert/strict';
assert.throws(() => serve({}), {code:'ERR_INVALID_ARG_TYPE'});
const service = serve(req => new Response(req.method), {port:0, hostname:'localhost'});
assert.ok(service instanceof Server);
assert.ok(service.port > 0);
assert.equal(service.hostname,'localhost');
assert.equal(service.development,false);
assert.equal(service.unref().ref(),service);
assert.throws(() => serve({port:service.port, hostname:'localhost', fetch(){}}), {code:'EADDRINUSE'});
Promise.all([service.stop(),service.stop(true)]).then(() => {
  assert.equal(service.pendingRequests,0);
  console.log('Serve validation, binding and shutdown passed');
});
