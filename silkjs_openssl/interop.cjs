// Exercise agreement and key usage restrictions in the native realm.
"use strict"
const assert=require('node:assert/strict'),crypto=require('crypto'),subtle=crypto.subtle
const msg=Buffer.from('silkjs')
async function roundtrip(){
  for(const a of [{name:'ECDH',namedCurve:'P-256'},{name:'X25519'}]){
    const left=await subtle.generateKey(a,false,['deriveBits','deriveKey']),right=await subtle.generateKey(a,true,['deriveBits'])
    const raw=await subtle.exportKey('raw',right.publicKey)
    const rightPublic=await subtle.importKey('raw',raw,a,true,[])
    const x=await subtle.deriveBits({...a,public:rightPublic},left.privateKey,256)
    const y=await subtle.deriveBits({...a,public:left.publicKey},right.privateKey,256)
    assert.deepEqual(new Uint8Array(x),new Uint8Array(y))
    assert.equal((await subtle.deriveKey({...a,public:rightPublic},left.privateKey,{name:'AES-GCM',length:256},true,['encrypt'])).algorithm.length,256)
    const jwk=await subtle.exportKey('jwk',right.privateKey)
    assert.equal((await subtle.importKey('jwk',jwk,a,true,['deriveBits'])).type,'private')
  }
  for(const name of ['RSA-PSS','RSASSA-PKCS1-v1_5','RSA-OAEP']){
    const oaep=name==='RSA-OAEP',a={name,hash:'SHA-256',modulusLength:1024,publicExponent:new Uint8Array([1,0,1])}
    const {publicKey,privateKey}=await subtle.generateKey(a,true,oaep?['encrypt','decrypt']:['sign','verify'])
    const key=await subtle.importKey('jwk',await subtle.exportKey('jwk',privateKey),a,true,oaep?['decrypt']:['sign'])
    if(!oaep){
      const alg={name,saltLength:32}
      const signature=await subtle.sign(alg,key,msg)
      assert.equal(await subtle.verify(alg,publicKey,signature,msg),true)
    }else{
      const alg={name,label:Buffer.from('label')}
      const ciphertext=await subtle.encrypt(alg,publicKey,msg)
      assert.deepEqual(Buffer.from(await subtle.decrypt(alg,key,ciphertext)),msg)
      await assert.rejects(subtle.decrypt({name},key,ciphertext),{name:'OperationError'})
    }
  }
  console.log('WebCrypto agreement, RSA and JWK roundtrips passed')
}
roundtrip().catch(err=>{console.error(err);process.exitCode=1})
