const tls=require('tls'), fs=require('node:fs')
const cert=fs.readFileSync(process.argv[2],'utf8'),key=fs.readFileSync(process.argv[3],'utf8')
function ensure(value){if(!value)throw new Error('TLS check failed')}
function transfer(from,to){
  const bytes=from.drain()
  if(bytes.length){
    const mid=bytes.length>>1
    to.feed(bytes.subarray(0,mid))
    to.feed(bytes.subarray(mid))
  }
}
function pair(version,name,rejectUnauthorized=true){
  const options={maxVersion:version,minVersion:version,ALPNProtocols:['h2','http/1.1']}
  const server=tls.createSecureContext({...options,key,cert,ca:cert})
  const client=tls.createSecureContext({...options,key,cert,ca:cert})
  const s=new tls.MemorySession(server,{isServer:true,requestCert:true})
  const c=new tls.MemorySession(client,{servername:name,rejectUnauthorized})
  try{
    for(let i=0;i<16;i++){
      const left=c.handshake()
      transfer(c,s)
      const right=s.handshake()
      transfer(s,c)
      if(left&&right)break
    }
    if(!rejectUnauthorized){
      ensure(!c.authorized&&c.authorizationError==='ERR_TLS_CERT_ALTNAME_INVALID')
      ensure(s.authorized)
      return
    }
    ensure(name==='localhost')
    ensure(s.authorized&&c.authorized)
    ensure(s.getProtocol()===version&&c.getProtocol()===version)
    ensure(s.alpnProtocol==='h2'&&c.alpnProtocol==='h2'&&s.servername===name)
    ensure(s.getCipher().name===c.getCipher().name)
    ensure(c.getPeerCertificate().raw.toString('hex')===server.getCertificate().toString('hex'))
    ensure(c.write(Buffer.from('ping'))===4)
    transfer(c,s)
    ensure(s.read().toString()==='ping')
    ensure(s.write(Buffer.from('pong'))===4)
    transfer(s,c)
    ensure(c.read().toString()==='pong')
    c.shutdown()
    transfer(c,s)
    ensure(s.read().length===0)
  }catch(e){
    if(!rejectUnauthorized||name==='localhost'||e.code!=='ERR_SSL_TLS_OPERATION_FAILED')throw e
    ensure(!c.authorized)
  }finally{c.close();s.close();client.close();server.close()}
}
pair('TLSv1.2','localhost')
pair('TLSv1.3','localhost')
pair('TLSv1.3','wrong.test',false)
pair('TLSv1.3','wrong.test')
const crypto=require('node:crypto')
const own=new crypto.X509Certificate(cert)
const matching=crypto.createPrivateKey(key)
ensure(own.checkPrivateKey(matching)&&own.checkHost('localhost')==='localhost')
own.raw.fill(0)
ensure(own.checkPrivateKey(matching)&&own.checkHost('localhost')==='localhost')
ensure(own.subjectAltName==='DNS:localhost')
ensure(__tls('openHandles',[])===0)
console.log('Memory TLS passed')
