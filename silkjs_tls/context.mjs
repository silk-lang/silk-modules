// Adapted from the context case of tls-contracts-smoke.cjs at f87d615.
import tls, { createSecureContext, getCiphers, convertALPNProtocols, DEFAULT_MIN_VERSION, DEFAULT_MAX_VERSION } from 'node:tls'
console.log(DEFAULT_MIN_VERSION, DEFAULT_MAX_VERSION, getCiphers().includes('tls_aes_128_gcm_sha256'))
const o={}
convertALPNProtocols(['h2','http/1.1'],o)
console.log(o.ALPNProtocols.toString('hex'))
for (const options of [{sigalgs:''},{sigalgs:1},{crl:'bad'},{ticketKeys:Buffer.alloc(47)},{ticketKeys:'bad'},{sessionTimeout:-1},{ecdhCurve:1},{secureOptions:'bad'}]) {
  try { createSecureContext(options); console.log('unexpected success') }
  catch(e) { console.log(e.code) }
}
try { tls.createSecureContext({sigalgs:'not-a-signature'});console.log('unexpected success') }
catch(e) { console.log('invalid signature algorithm rejected') }
const c=createSecureContext({minVersion:'TLSv1.2',maxVersion:'TLSv1.3'})
c.context.close()
