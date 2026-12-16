const {URL,URLSearchParams,pathToFileURL,fileURLToPath,domainToASCII,domainToUnicode,urlToHttpOptions,format,parse,resolve}=require('node:url');
const qs=require('node:querystring')
const printRow=(...args)=>console.log(JSON.stringify(args));
for (const spec of ['https://name:pa%40ss@EXAMPLE.COM:443/a/../b/?x=1&x=2#ok','http://[::1]:8080/abc?x=2#f','https://bücher.example/路径?city=東京','file:///tmp/abc%20def','mailto:hello@example.com','data:text/plain,Hello%20world','https://example.org?#','https://x/a%20b','ftp://example.com:21','http://example.org:80','http://127.0.0.1:9090/']) {
 const u=new URL(spec);
 printRow(u.href,u.origin,u.protocol,u.username,u.password,u.host,u.hostname,u.port,u.pathname,u.search,u.hash,u.toJSON(),[...u.searchParams]);
}
const u=new URL('../x?a=1&a=2&b+=4+x','https://foo/a/b');
const p=u.searchParams;
printRow(p.size,p.has('a'),p.has('a','2'),p.get('a'),p.getAll('a'),p.get('b '),p.toString());
p.append('z','ñ');p.append('a','x');p.delete('a','1');printRow(p.size,u.href);p.set('a','ok ~');p.sort();printRow([...p.keys()],[...p.values()],[...p.entries()],u.href);
u.search='?a=54#a';printRow(u.href,p===u.searchParams,p.get('a'));u.href='https://bar/a?x=2';printRow(u.href,p===u.searchParams,p.get('x'));
u.pathname='cc/dd ?#';u.username='a b';u.password='a:b@c';u.hash='x y';u.port='8443';u.hostname='BÜCHER.DE';printRow(u.href,format(u,{unicode:true,auth:false,fragment:false}),urlToHttpOptions(u));
for (const s of ['a=hello+world&b=%3F&a=%40&a=1','?x=y&=&empty&bad=%','x[]=2&x[]=1','a=&b','a=ñ'])printRow(s,qs.parse(s),qs.stringify(qs.parse(s)),[...new URLSearchParams(s)]);
printRow(qs.parse('a:1;b:2;c:3',';',':',{maxKeys:2}),qs.stringify({a:[1,2],b:null,ok:true,qq:'ä +?',bad:Infinity}),qs.escape('a*~ %'),qs.unescape('a+%20b'));
for (const name of ['/tmp/an example#1?.xyz','/tmp/[x]~a|%b','/var/tmp/café/','/','/tmp/foo/../b']) {const f=pathToFileURL(name);printRow(f.href,fileURLToPath(f));}
printRow(resolve('https://x/a/b','../z?x+y'),domainToASCII('BÜCHER.de'),domainToUnicode('xn--bcher-kva.de'));
for (const name of ['http://x/a','file://a/b','file:///a%2Fb','file:///x%xy'])try{printRow(fileURLToPath(name))}catch(e){printRow(e.name,e.code)}
printRow(URL.canParse('abc'), URL.canParse('/abc','https://example.com'), URL.parse('bad'), URL.parse('https://x').href)
// UTF-8 text on either side of an incomplete four-byte sequence.
const decoder = new TextDecoder('utf-8');
const relative = new URL('../x?name=é', 'https://example.org/a/b');
printRow(relative.href, [...relative.searchParams], decoder.decode(new Uint8Array([240,159]), {stream:true}),
  decoder.decode(new Uint8Array([146,160])), new TextEncoder().encode('é').length);
for (const host of [String.fromCodePoint(0x11db0), String.fromCodePoint(0x1e6c0), String.fromCodePoint(0x11daf), 'ＦＯＯ', 'a\u200Db', '\u0301a']) {
  let parsed;
  try { parsed = new URL('https://' + host + '.example/').hostname; }
  catch (err) { parsed = err.code; }
  const ascii = domainToASCII(host);
  printRow(parsed, ascii, domainToUnicode(ascii));
}
for(const s of ['https://x/a[b]|~%?#z#[a]','https://x/?a[]=3%2F%xy#abc#x','file:/tmp/x','http://x:','https://x/a/%2e%2E/x','https://x/%70ath?c=d#x#y','https://foo/a%2fb/./x','https://x/ a?#é','https://a/%23x?q=a+b%2Fb&d=2#section',' https://A/path ']){
  const u=new URL(s);
  console.log(JSON.stringify([u.href, [...u.searchParams]]));
}

// Repeated parsing must never share mutable properties or live search params.
const input = '../items?a=1#here';
const base = 'https://example.com/store/cart';
const first = new URL(input, base);
const second = URL.parse(input, base);
first.hostname = 'test.invalid';
first.searchParams.set('a', '42');
second.hash = 'there';
printRow(first.href, second.href, new URL(input, base).href, first.searchParams === second.searchParams);
printRow(new URL(input, 'https://example.org/').href, URL.canParse('https://x/', ''));
for (const name of ['0x7f.1', '0177.0.1', '127.0.0.256', '[2001:0db8::0001]', 'a%62c', 'abc/path', 'xn--']) {
  printRow(name, domainToASCII(name), domainToUnicode(name));
}
for (const spec of ['non-spec:/.//path', 'data:text/plain,hi  ?test', 'blob:ftp://host/path',
                    'file:///C|/dir/../a', 'https://a@b:p%40ss@host/?q=1', 'http://0x7f.1/']) {
  const next = new URL(spec);
  printRow(next.href, next.origin, next.pathname);
}
const changed = new URL('https://a:1234/path');
changed.host = '[::1]:invalid';
changed.hostname = 'other:80';
changed.protocol = 'file:';
printRow(changed.href);
changed.port = '443/test';
changed.username = 'hi%20user';
changed.password = 'A:bad/=x';
changed.pathname = 'a/../b ?# ';
changed.search = "x='&y=#";
printRow(changed.href);
