var __print = (typeof print === 'function') ? print : console.log.bind(console);
var __h = 5381;
function mix(s) { s = String(s); for (var i = 0; i < s.length; i++) __h = (Math.imul(__h, 33) + s.charCodeAt(i)) | 0; }
function bench(n, body) {
  body(Math.min(n, 3));
  __h = 5381;
  var t0 = Date.now();
  body(n);
  var ms = Date.now() - t0;
  __print('check ' + (__h >>> 0).toString(16));
  __print('ms ' + ms);
}
