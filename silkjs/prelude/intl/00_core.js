// ECMA-402 Intl for SilkJS. The files in this folder form one script, in
// name order. They port the pinned SilkJS engine (js_intl_*.silk and
// intl_*.silk), which in turn pins QuickJS intl/*.c (7d1c13c5), so the
// behavior, including the reference's simplifications, matches the original
// engine. CLDR tables come from the hidden `__intl` hook (intl_native.silk).
//
// This file holds the shared operations: option reading, language tag
// validation and canonicalization (intl.c:381-1285), locale lists and the
// locale data lookup.
(function(){
'use strict';
const native=globalThis.__intl;
delete globalThis.__intl;

// Intrinsics captured before user code runs.
const O=Object,A=Array,Str=String,Num=Number,Sym=Symbol,Big=globalThis.BigInt,Dt=Date,Mth=Math;
const TypeErr=TypeError,RangeErr=RangeError;
const create=O.create,define=O.defineProperty,getProto=O.getPrototypeOf,freeze=O.freeze,keysOf=O.keys;
const getOwn=O.getOwnPropertyDescriptor,isExtensible=O.isExtensible;
const apply=Reflect.apply,ownKeys=Reflect.ownKeys,has=Reflect.has;
const isArray=A.isArray,floor=Mth.floor,trunc=Mth.trunc,abs=Mth.abs,min=Mth.min,max=Mth.max,pow=Mth.pow;
const isNaN_=Num.isNaN,isFinite_=Num.isFinite;
const parseJson=JSON.parse;
const fromCodePoint=Str.fromCodePoint;
const iteratorSymbol=Sym.iterator,toStringTag=Sym.toStringTag,toPrimitive=Sym.toPrimitive;
const dateValueOf=Dt.prototype.valueOf;
const NaN_=0/0;

function isObject(v){return (typeof v==='object'&&v!==null)||typeof v==='function'}
function callable(v){return typeof v==='function'}
// ToString, rejecting symbols the way the spec does.
function toStr(v){
  if(typeof v==='string')return v;
  if(typeof v==='symbol')throw new TypeErr('cannot convert symbol to string');
  return Str(v);
}
// ToString for strings the reference copies into C strings: an embedded NUL
// raises a RangeError there.
function toTag(v){
  const s=toStr(v);
  if(s.indexOf('\0')!==-1)throw new RangeErr('string contains embedded null character');
  return s;
}
function toNum(v){return typeof v==='number'?v:+v}
function toObj(v){
  if(v===null||v===undefined)throw new TypeErr('cannot convert to object');
  return O(v);
}
function lower(s){
  let out='';
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    out+=c>=65&&c<=90?Str.fromCharCode(c+32):s[i];
  }
  return out;
}
function upper(s){
  let out='';
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    out+=c>=97&&c<=122?Str.fromCharCode(c-32):s[i];
  }
  return out;
}
// Defines rather than assigns, so setters on Object.prototype stay unseen.
function push(list,v){define(list,list.length,{value:v,writable:true,enumerable:true,configurable:true});return list}
function slice(list,from,to){
  const out=[];
  if(to===undefined)to=list.length;
  for(let i=from;i<to;i++)push(out,list[i]);
  return out;
}
function indexOf(list,v){for(let i=0;i<list.length;i++)if(list[i]===v)return i;return -1}
function contains(list,v){return indexOf(list,v)!==-1}
function join(list,sep){
  let out='';
  for(let i=0;i<list.length;i++){if(i)out+=sep;out+=list[i]}
  return out;
}
function split(s,sep){
  const out=[];
  let start=0;
  for(;;){
    const at=s.indexOf(sep,start);
    if(at===-1){push(out,s.slice(start));return out}
    push(out,s.slice(start,at));
    start=at+sep.length;
  }
}
// Byte-wise strcmp order, which is code unit order for ASCII tags.
function compareText(a,b){return a<b?-1:a>b?1:0}
function sortStrings(list){
  for(let i=1;i<list.length;i++){
    const v=list[i];
    let j=i-1;
    while(j>=0&&compareText(list[j],v)>0){list[j+1]=list[j];j--}
    list[j+1]=v;
  }
  return list;
}
// A fresh array the caller owns, with ordinary data elements.
function arrayOf(list){
  const out=[];
  for(let i=0;i<list.length;i++)define(out,i,{value:list[i],writable:true,enumerable:true,configurable:true});
  return out;
}

// Generated CLDR tables, parsed once per key.
const tableCache=create(null);
function data(table,key){
  const id=table+'\n'+key;
  let v=tableCache[id];
  if(v===undefined){
    const text=native('data',table,key);
    v=text===undefined?null:parseJson(text);
    tableCache[id]=v;
  }
  return v;
}
function tableKeys(table){
  const text=native('keys',table);
  const list=split(text,'\n');
  list.length--;
  return list;
}

// Internal slots. A private field stamped onto an object brands it: the
// field survives prototype changes and cannot be observed or forged.
class Stamp{constructor(o){return o}}
function slots(){
  class Slots extends Stamp{
    #record;
    constructor(o,record){super(o);this.#record=record}
    static get(o){return isObject(o)&&#record in o?o.#record:undefined}
  }
  return {set(o,record){new Slots(o,record);return record},get:Slots.get};
}

// Caches a pure function of one string (a locale tag) by its argument.
function memo(fn){
  const cache=create(null);
  let count=0;
  return function(key){
    let v=cache[key];
    if(v===undefined){v=fn(key);if(count++<512)cache[key]=v}
    return v;
  };
}

// Property definitions with the attributes of built-ins.
function method(owner,name,fn,length){
  if(typeof name==='string'&&fn.name!==name)define(fn,'name',{value:name,configurable:true});
  if(length!==undefined)define(fn,'length',{value:length,configurable:true});
  define(owner,name,{value:fn,writable:true,enumerable:false,configurable:true});
}
// Copies the methods of a literal, whose shorthand functions are not
// constructors, onto owner as non-enumerable properties.
function methods(owner,literal){
  const names=ownKeys(literal);
  for(let i=0;i<names.length;i++){
    const d=getOwn(literal,names[i]);
    if(d.get||d.set){
      if(d.get)define(d.get,'name',{value:'get '+names[i],configurable:true});
      if(d.set)define(d.set,'name',{value:'set '+names[i],configurable:true});
      define(owner,names[i],{get:d.get,set:d.set,enumerable:false,configurable:true});
    }else define(owner,names[i],{value:d.value,writable:true,enumerable:false,configurable:true});
  }
}
function tag(owner,name){define(owner,toStringTag,{value:name,configurable:true})}
// An anonymous built-in function: name '' and the given length.
function anonymous(fn,length){
  define(fn,'name',{value:'',configurable:true});
  define(fn,'length',{value:length,configurable:true});
  return fn;
}
// The constructor's prototype: newTarget.prototype when it is an object,
// otherwise the intrinsic (GetPrototypeFromConstructor).
function protoFrom(newTarget,fallback){
  if(newTarget===undefined)return fallback;
  const p=newTarget.prototype;
  return isObject(p)?p:fallback;
}
// Installs ctor as Intl[name] with the attributes of a built-in constructor.
function constructor(ctor,name,length,proto){
  define(ctor,'name',{value:name,configurable:true});
  define(ctor,'length',{value:length,configurable:true});
  define(ctor,'prototype',{value:proto,writable:false,enumerable:false,configurable:false});
  define(proto,'constructor',{value:ctor,writable:true,enumerable:false,configurable:true});
  tag(proto,'Intl.'+name);
  define(Intl,name,{value:ctor,writable:true,enumerable:false,configurable:true});
}

// GetOptionsObject: undefined becomes a fresh null-prototype object.
function getOptionsObject(options){
  if(options===undefined)return create(null);
  if(!isObject(options))throw new TypeErr('options must be an object');
  return options;
}
// CoerceOptionsToObject.
function toOptions(options){
  if(options===undefined)return create(null);
  return toObj(options);
}
// js_intl_get_string_option: the index of the option's string in values,
// or fallback when the property is undefined.
function stringOption(options,prop,values,fallback){
  const v=options[prop];
  if(v===undefined)return fallback;
  const s=toTag(v);
  for(let i=0;i<values.length;i++)if(values[i]===s)return i;
  throw new RangeErr('invalid '+prop);
}
// GetOption with type "string": the value itself.
function stringValue(options,prop,values,fallback){
  const v=options[prop];
  if(v===undefined)return fallback;
  const s=toStr(v);
  if(values!==undefined&&!contains(values,s))throw new RangeErr('invalid '+prop);
  return s;
}
function booleanOption(options,prop,fallback){
  const v=options[prop];
  return v===undefined?fallback:!!v;
}
// js_intl_get_number_option: undefined when absent, else an integer in
// min..max. NaN and out of range values raise a RangeError.
function numberOption(options,prop,lo,hi){
  const v=options[prop];
  if(v===undefined)return undefined;
  const n=toNum(v);
  if(n!==n||n<lo||n>hi)throw new RangeErr(prop+' out of range');
  return trunc(n);
}
// DefaultNumberOption.
function defaultNumber(v,lo,hi,fallback){
  if(v===undefined)return fallback;
  const n=toNum(v);
  if(n!==n||n<lo||n>hi)throw new RangeErr('value out of range');
  return floor(n);
}

// Language tags, pinned intl.c:381-1285.
function isAlpha(s){
  if(s.length===0)return true;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i)|32;if(c<97||c>122)return false}
  return true;
}
function isDigit(s){
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c<48||c>57)return false}
  return true;
}
function isAlnum(s){
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    if(!(c>=48&&c<=57)&&!((c|32)>=97&&(c|32)<=122))return false;
  }
  return true;
}
const IRREGULAR=['en-gb-oed','i-ami','i-bnn','i-default','i-enochian','i-hak','i-klingon','i-lux','i-mingo',
  'i-navajo','i-pwn','i-tao','i-tay','i-tsu','sgn-be-fr','sgn-be-nl','sgn-ch-de','no-bok','no-nyn','zh-min','zh-min-nan'];
function isVariant(s){
  const n=s.length;
  return (n>=5&&n<=8&&isAlnum(s))||(n===4&&isDigit(s[0])&&isAlnum(s.slice(1)));
}
function isTKey(s){return s.length===2&&isAlpha(s[0])&&isDigit(s[1])}
function seenBefore(parts,from,i){
  for(let j=from;j<i;j++)if(parts[j]===parts[i])return true;
  return false;
}

function isWellFormed(tag){
  if(tag.length===0||tag.length>=512||tag[0]==='-')return false;
  const low=lower(tag);
  if(contains(IRREGULAR,low))return false;
  const parts=split(low,'-');
  if(parts.length>=64)return false;
  const first=parts[0];
  if(first.length===0)return false;
  if(!((first.length>=2&&first.length<=3)||(first.length>=5&&first.length<=8))||!isAlpha(first))return false;
  let state=0,hasScript=false,hasRegion=false,singleton='',extHasSubtag=false,tlang=0,uKeys=false;
  const seen=create(null);
  for(let i=1;i<parts.length;i++){
    const s=parts[i],len=s.length;
    if(len===0)return false;
    if(state===2){
      if(len>8||!isAlnum(s))return false;
      continue;
    }
    if(state===1){
      if(len===1){
        if(!extHasSubtag)return false;
        if(singleton==='t'&&tlang===5)return false;
        state=0;singleton='';tlang=0;uKeys=false;
        i--;
        continue;
      }
      extHasSubtag=true;
      if(singleton==='t'){
        if(tlang===0){
          if(((len>=2&&len<=3)||(len>=5&&len<=8))&&isAlpha(s))tlang=1;
          else if(isTKey(s))tlang=5;
          else return false;
        }else if(tlang===1){
          if(len===4&&isAlpha(s))tlang=2;
          else if((len===2&&isAlpha(s))||(len===3&&isDigit(s)))tlang=3;
          else if(isVariant(s)){if(seenBefore(parts,2,i))return false;tlang=4}
          else if(isTKey(s))tlang=5;
          else return false;
        }else if(tlang===2){
          if((len===2&&isAlpha(s))||(len===3&&isDigit(s)))tlang=3;
          else if(isVariant(s)){if(seenBefore(parts,2,i))return false;tlang=4}
          else if(isTKey(s))tlang=5;
          else return false;
        }else if(tlang===3){
          if(isVariant(s)){if(seenBefore(parts,2,i))return false;tlang=4}
          else if(isTKey(s))tlang=5;
          else return false;
        }else if(tlang===4){
          if(isVariant(s)){if(seenBefore(parts,2,i))return false}
          else if(isTKey(s))tlang=5;
          else return false;
        }else if(tlang===5){
          if(len>=3&&len<=8&&isAlnum(s))tlang=6;
          else return false;
        }else if(tlang===6){
          if(len>=3&&len<=8&&isAlnum(s)){}
          else if(isTKey(s))tlang=5;
          else return false;
        }
      }else if(singleton==='u'){
        const key=len===2&&isAlnum(s)&&isAlpha(s[1]);
        if(!uKeys){
          if(key)uKeys=true;
          else if(!(len>=3&&len<=8&&isAlnum(s)))return false;
        }else if(!key&&!(len>=3&&len<=8&&isAlnum(s)))return false;
      }else if(len<2||len>8||!isAlnum(s))return false;
      continue;
    }
    if(len===1){
      if(!isAlnum(s))return false;
      if(s==='x'){
        if(i+1>=parts.length)return false;
        state=2;
        continue;
      }
      if(seen[s])return false;
      seen[s]=true;
      if(i+1>=parts.length)return false;
      singleton=s;tlang=0;uKeys=false;extHasSubtag=false;state=1;
      continue;
    }
    if(!hasScript&&!hasRegion&&len===4&&isAlpha(s)){hasScript=true;continue}
    if(!hasRegion&&((len===2&&isAlpha(s))||(len===3&&isDigit(s)))){hasRegion=true;continue}
    if(isVariant(s)){
      if(seenBefore(parts,1,i))return false;
      continue;
    }
    return false;
  }
  if(state===1&&singleton==='t'&&tlang===5)return false;
  return true;
}

const U_VALUE_ALIASES={
  ca:{'ethiopic-amete-alem':'ethioaa',islamicc:'islamic-civil'},
  ms:{imperial:'uksystem'},
  ks:{primary:'level1',tertiary:'level3'},
  tz:{cnckg:'cnsha',eire:'iedub',est:'papty',gmt0:'gmt',uct:'utc',zulu:'utc'},
  rg:{no23:'no50',cn11:'cnbj',cz10a:'cz110',fra:'frges',frg:'frges',lud:'lucl'},
  sd:{no23:'no50',cn11:'cnbj',cz10a:'cz110',fra:'frges',frg:'frges',lud:'lucl'},
};
const isRegion=s=>(s.length===2&&isAlpha(s))||(s.length===3&&isDigit(s));
const isScript=s=>s.length===4&&isAlpha(s);
const isFieldKey=s=>s.length===2&&((isAlpha(s[0])&&isDigit(s[1]))||(isDigit(s[0])&&isAlpha(s[1])));

// canonicalize_locale: a well-formed tag in the reference's canonical form.
function canonicalize(locale){
  let sub=split(locale,'-');
  let n=sub.length;
  const l0=lower(sub[0]);
  if(l0==='cmn')sub[0]='zh';
  else if(n===1&&l0==='ji')sub[0]='yi';
  else if(n===1&&l0==='in')sub[0]='id';
  else if(n===2&&l0==='sgn'&&lower(sub[1])==='gr'){sub=['gss'];n=1}
  else if(n===2&&l0==='de'&&lower(sub[1])==='dd')sub[1]='DE';
  else if(l0==='mo')sub[0]='ro';
  else if(l0==='aar')sub[0]='aa';
  else if(l0==='heb')sub[0]='he';
  else if(l0==='ces')sub[0]='cs';
  else if(l0==='sh'){
    let found=false;
    for(let i=1;i<n;i++)if(isScript(sub[i])){found=true;break}
    sub[0]='sr';
    if(!found){sub.splice(1,0,'Latn');n++}
  }else if(l0==='cnr'){
    let found=false,at=1;
    for(let i=1;i<n;i++){
      if(isScript(sub[i]))at=i+1;
      else if(isRegion(sub[i])){found=true;break}
    }
    sub[0]='sr';
    if(!found){sub.splice(at,0,'ME');n++}
  }else if(n===2){
    const l1=lower(sub[1]);
    const whole={'hy arevela':'hy','hy arevmda':'hyw','art lojban':'jbo','cel gaulish':'xtg','zh guoyu':'zh','zh hakka':'hak','zh xiang':'hsn'}[l0+' '+l1];
    if(whole!==undefined){sub=[whole];n=1}
  }
  // Extension blocks, in the reference's order of discovery.
  const blocks=[];
  let baseEnd=n;
  for(let i=1;i<n;i++){
    if(sub[i].length===1){
      const c=lower(sub[i]);
      if(blocks.length<16){
        let j=i+1;
        while(j<n&&sub[j].length!==1)j++;
        push(blocks,{start:i,len:j-i,singleton:c});
        i=j-1;
      }
      baseEnd=i;
      if(c==='x'){
        if(blocks.length>0)blocks[blocks.length-1].len=n-blocks[blocks.length-1].start;
        break;
      }
    }
  }
  if(blocks.length>0)baseEnd=blocks[0].start;
  // qsort by singleton. The reference's qsort is not stable, but a tag has
  // at most one block per singleton.
  for(let i=1;i<blocks.length;i++){
    const b=blocks[i];
    let j=i-1;
    while(j>=0&&blocks[j].singleton>b.singleton){blocks[j+1]=blocks[j];j--}
    blocks[j+1]=b;
  }
  // Case rules.
  let inExtension=false,hasScript=false,hasRegion=false;
  for(let i=0;i<n;i++){
    const len=sub[i].length;
    if(inExtension){
      if(len===1)inExtension=false;
      else{sub[i]=lower(sub[i]);continue}
    }
    if(len===1){
      if(sub[i]==='x'||sub[i]==='X'){
        for(let k=i;k<n;k++)sub[k]=lower(sub[k]);
        break;
      }
      sub[i]=lower(sub[i]);
      inExtension=true;
      continue;
    }
    if(i===0){sub[i]=lower(sub[i]);continue}
    if(!hasScript&&!hasRegion&&isScript(sub[i])){
      sub[i]=upper(sub[i][0])+lower(sub[i].slice(1));
      hasScript=true;
      continue;
    }
    if(!hasRegion&&isRegion(sub[i])){
      let r=upper(sub[i]);
      if(r==='554')r='NZ';
      if(r==='SU'||r==='810'){
        let armn=sub[0]==='hy';
        if(!armn&&hasScript){
          for(let j=i-1;j>0;j--)if(isScript(sub[j])){armn=sub[j]==='Armn';break}
        }
        r=armn?'AM':'RU';
      }else if(r==='CS')r='RS';
      else if(r==='NT')r='SA';
      sub[i]=r;
      hasRegion=true;
      continue;
    }
    sub[i]=lower(sub[i]);
    if(sub[i]==='heploc')sub[i]='alalc97';
  }
  {
    let alalc=false,hepburn=false;
    for(let i=0;i<baseEnd;i++){if(sub[i]==='alalc97')alalc=true;if(sub[i]==='hepburn')hepburn=true}
    if(alalc&&hepburn)for(let i=0;i<baseEnd;i++)if(sub[i]==='hepburn')sub[i]='';
  }
  {
    let start=0;
    if(baseEnd>1){
      start=baseEnd>2&&isScript(sub[1])?2:1;
      if(start<baseEnd&&isRegion(sub[start]))start++;
    }
    if(start<baseEnd&&baseEnd-start>1){
      const v=sortStrings(slice(sub,start,baseEnd));
      for(let i=0;i<v.length;i++)sub[start+i]=v[i];
    }
  }
  {
    let at=-1;
    const l=lower(sub[0]);
    const names=l==='art'?['lojban']:l==='cel'?['gaulish']:l==='zh'?['guoyu','hakka','xiang']:[];
    if(names.length)for(let i=1;i<baseEnd;i++)if(contains(names,lower(sub[i]))){at=i;break}
    if(at>=0){
      const v=lower(sub[at]);
      sub[0]=l==='art'?'jbo':l==='cel'?'xtg':v==='guoyu'?'zh':v==='hakka'?'hak':'hsn';
      sub[at]='';
      const kept=[];
      for(let j=0;j<baseEnd;j++)if(sub[j].length>0)push(kept,sub[j]);
      // Later blocks keep their original subtag indexes: only the slots
      // before baseEnd move.
      for(let j=0;j<kept.length;j++)sub[j]=kept[j];
      baseEnd=kept.length;
    }
  }
  let out='';
  for(let i=0;i<baseEnd;i++){
    if(sub[i].length===0)continue;
    if(out.length>0)out+='-';
    out+=sub[i];
  }
  for(let e=0;e<blocks.length;e++){
    const block=blocks[e];
    const singleton=sub[block.start];
    if(singleton==='t'){
      const tStart=block.start+1,tLen=block.len-1;
      let hasLang=false,langEnd=0;
      if(tLen>0){
        const f=sub[tStart];
        if((f.length===2||f.length===3||(f.length>=5&&f.length<=8))&&isAlpha(f)){
          hasLang=true;langEnd=1;
          if(langEnd<tLen&&isScript(sub[tStart+langEnd]))langEnd++;
          if(langEnd<tLen&&isRegion(sub[tStart+langEnd]))langEnd++;
          while(langEnd<tLen&&!isFieldKey(sub[tStart+langEnd]))langEnd++;
        }
      }
      if(hasLang){
        let v=1;
        if(v<langEnd&&isScript(sub[tStart+v]))v++;
        if(v<langEnd&&isRegion(sub[tStart+v]))v++;
        if(v<langEnd&&langEnd-v>1){
          const sorted=sortStrings(slice(sub,tStart+v,tStart+langEnd));
          for(let i=0;i<sorted.length;i++)sub[tStart+v+i]=sorted[i];
        }
        if(sub[tStart]==='iw')sub[tStart]='he';
      }
      const fields=[];
      let pos=hasLang?langEnd:0;
      while(pos<tLen){
        const key=sub[tStart+pos];
        pos++;
        const values=[];
        while(pos<tLen){
          const s=sub[tStart+pos];
          if(isFieldKey(s))break;
          if(values.length<4)push(values,s==='names'?'prprname':s);
          pos++;
        }
        if(fields.length<16)push(fields,{key,values});
      }
      for(let a=0;a<fields.length-1;a++)for(let b=a+1;b<fields.length;b++)
        if(compareText(fields[a].key,fields[b].key)>0){const t=fields[a];fields[a]=fields[b];fields[b]=t}
      out+='-t';
      if(hasLang)for(let j=0;j<langEnd;j++)out+='-'+sub[tStart+j];
      for(let j=0;j<fields.length;j++){
        out+='-'+fields[j].key;
        for(let k=0;k<fields[j].values.length;k++)out+='-'+fields[j].values[k];
      }
      continue;
    }
    for(let j=0;j<block.len;j++){
      const s=sub[block.start+j];
      if(singleton==='u'&&s.length===2&&isAlnum(s[0])&&isAlpha(s[1])){
        let skip=false,value;
        if(j+1<block.len){
          const next=sub[block.start+j+1];
          if(next.length!==1){
            value=next;
            if(next==='yes'&&(s==='kb'||s==='kc'||s==='kh'||s==='kk'||s==='kn'))skip=true;
            else if(next==='true')skip=true;
            else if(s==='ca'&&next==='ethiopic'&&j+3<block.len&&sub[block.start+j+2]==='amete'&&sub[block.start+j+3]==='alem'){
              value='ethioaa';j+=2;
            }else{
              const aliases=U_VALUE_ALIASES[s];
              if(aliases!==undefined&&aliases[next]!==undefined)value=aliases[next];
            }
          }
        }
        out+='-'+s;
        if(value!==undefined&&!skip){out+='-'+value;j++}
        else if(skip)j++;
        continue;
      }
      out+='-'+s;
    }
  }
  return out;
}

// Locale objects register how to read their tag here (Locale is defined later).
let localeTagOf=function(){return undefined};
function canonicalizeOne(value){
  if(typeof value!=='string'&&!isObject(value))throw new TypeErr('locale must be a string or object');
  let tag;
  if(isObject(value)){
    const t=localeTagOf(value);
    tag=t!==undefined?t:toTag(value);
  }else tag=toTag(value);
  return canonicalTag(tag);
}
// Canonical form of a tag, or RangeError. Pure in the tag, so results are
// kept: locale resolution repeats the same few tags.
let tagCache=create(null),tagCount=0;
function canonicalTag(tag){
  let v=tagCache[tag];
  if(v===undefined){
    if(!isWellFormed(tag))throw new RangeErr('invalid language tag');
    v=canonicalize(tag);
    if(++tagCount>512){tagCache=create(null);tagCount=1}
    tagCache[tag]=v;
  }
  return v;
}
// CanonicalizeLocaleList as a list of strings.
function localeList(locales){
  const result=[];
  if(locales===undefined)return result;
  if(typeof locales==='string'||(isObject(locales)&&localeTagOf(locales)!==undefined)){
    push(result,canonicalizeOne(locales));
    return result;
  }
  const o=toObj(locales);
  let len=toNum(o.length);
  len=len!==len?0:trunc(len);
  for(let k=0;k<len;k++){
    if(!(k in o))continue;
    const c=canonicalizeOne(o[k]);
    if(!contains(result,c))push(result,c);
  }
  return result;
}
function firstLocale(locales){
  const list=localeList(locales);
  return list.length?list[0]:undefined;
}
function stripExtensions(locale){
  let at=locale.indexOf('-u-');
  if(at===-1)at=locale.indexOf('-U-');
  return at===-1?locale:locale.slice(0,at);
}
// js_intl_extract_locale: the first requested locale without its Unicode
// extension, or en-US.
function extractLocale(locales){
  if(locales===undefined)return 'en-US';
  const first=firstLocale(locales);
  return first===undefined?'en-US':stripExtensions(first);
}
function isSupported(locale){
  return locale.length!==0&&locale!=='zxx'&&locale.slice(0,4)!=='zxx-';
}
function supportedLocalesOf(locales,options){
  if(locales===null)throw new TypeErr('null is not a valid locale list');
  if(locales===undefined)return [];
  if(options!==undefined)stringOption(toObj(options),'localeMatcher',['lookup','best fit'],1);
  const list=localeList(locales),out=[];
  for(let i=0;i<list.length;i++)if(isSupported(list[i]))push(out,list[i]);
  return arrayOf(out);
}

// Unicode extension keywords of a canonical tag.
function findUExtension(locale){
  const u=locale.indexOf('-u-'),x=locale.indexOf('-x-');
  if(u===-1||(x!==-1&&u>x))return -1;
  return u;
}
function hasUnicodeKey(locale,key){
  const u=findUExtension(locale);
  if(u===-1)return false;
  const parts=split(locale.slice(u+3),'-');
  for(let i=0;i<parts.length;i++)if(parts[i]===key)return true;
  return false;
}
// js_intl_locale_get_unicode_key: the value of key, or undefined. For nu
// only known numbering systems count.
function unicodeKey(locale,key){
  const u=findUExtension(locale);
  if(u===-1)return undefined;
  const parts=split(locale.slice(u+3),'-');
  for(let i=0;i<parts.length;i++){
    if(parts[i]!==key)continue;
    const values=[];
    for(let j=i+1;j<parts.length;j++){
      if(parts[j].length===1||parts[j].length===2)break;
      push(values,parts[j]);
    }
    if(values.length===0)return undefined;
    const v=join(values,'-');
    if(key==='nu'&&!isValidNumberingSystem(v))return undefined;
    return v;
  }
  return undefined;
}

// Numbering systems, intl.c:121-176 and 1933-2040.
const NUMBERING_SYSTEMS=['adlm','ahom','arab','arabext','armn','armnlow','bali','beng','bhks','brah','cakm','cham',
  'cyrl','deva','diak','ethi','finance','fullwide','gara','geor','gong','gonm','grek','greklow','gujr','gukh','guru',
  'hanidays','hanidec','hans','hansfin','hant','hantfin','hebr','hmng','hmnp','java','jpan','jpanfin','jpanyear',
  'kali','kawi','khmr','knda','krai','lana','lanatham','laoo','latn','lepc','limb','mathbold','mathdbl','mathmono',
  'mathsanb','mathsans','mlym','modi','mong','mroo','mtei','mymr','mymrepka','mymrpao','mymrshan','mymrtlng','nagm',
  'native','newa','nkoo','olck','onao','orya','osma','outlined','rohg','roman','romanlow','saur','segment','shrd',
  'sind','sinh','sora','sund','sunu','takr','talu','taml','tamldec','telu','thai','tibt','tirh','tnsa','tols',
  'traditio','vaii','wara','wcho'];
const DIGIT_BASE={adlm:0x1E950,ahom:0x11730,arab:0x0660,arabext:0x06F0,bali:0x1B50,beng:0x09E6,bhks:0x11C50,
  brah:0x11066,cakm:0x11136,cham:0xAA50,deva:0x0966,diak:0x11950,fullwide:0xFF10,gara:0x10D40,gong:0x11DA0,
  gonm:0x11D50,gujr:0x0AE6,gukh:0x16130,guru:0x0A66,hmng:0x16B50,hmnp:0x1E140,java:0xA9D0,kali:0xA900,
  kawi:0x11F50,khmr:0x17E0,knda:0x0CE6,krai:0x16D70,lana:0x1A80,lanatham:0x1A90,laoo:0x0ED0,latn:0x0030,
  lepc:0x1C40,limb:0x1946,mathbold:0x1D7CE,mathdbl:0x1D7D8,mathmono:0x1D7F6,mathsanb:0x1D7EC,mathsans:0x1D7E2,
  mlym:0x0D66,modi:0x11650,mong:0x1810,mroo:0x16A60,mtei:0xABF0,mymr:0x1040,mymrepka:0x116DA,mymrpao:0x116D0,
  mymrshan:0x1090,mymrtlng:0xA9F0,nagm:0x1E4F0,newa:0x11450,nkoo:0x07C0,olck:0x1C50,onao:0x1E5F1,orya:0x0B66,
  osma:0x104A0,outlined:0x1CCF0,rohg:0x10D30,saur:0xA8D0,segment:0x1FBF0,shrd:0x111D0,sind:0x112F0,sinh:0x0DE6,
  sora:0x110F0,sund:0x1BB0,sunu:0x11BF0,takr:0x116C0,talu:0x19D0,tamldec:0x0BE6,telu:0x0C66,thai:0x0E50,
  tibt:0x0F20,tirh:0x114D0,tnsa:0x16AC0,tols:0x11DE0,vaii:0xA620,wara:0x118E0,wcho:0x1E2F0};
const HANIDEC=[0x3007,0x4E00,0x4E8C,0x4E09,0x56DB,0x4E94,0x516D,0x4E03,0x516B,0x4E5D];
function isValidNumberingSystem(name){
  if(name==='native'||name==='traditio'||name==='finance')return false;
  return contains(NUMBERING_SYSTEMS,name);
}
// The digit d (0-9) in numbering system ns, as a string.
function digit(ns,d){
  if(ns==='hanidec')return fromCodePoint(HANIDEC[d]);
  const base=DIGIT_BASE[ns];
  return base===undefined?Str.fromCharCode(48+d):fromCodePoint(base+d);
}
// Replaces ASCII digits of s by the digits of numbering system ns.
function localizeDigits(s,ns){
  if(ns===undefined||ns==='latn')return s;
  let out='';
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    out+=c>=48&&c<=57?digit(ns,c-48):s[i];
  }
  return out;
}

// QuickJS locale-data.c records (js_intl_find_locale_data): an exact match,
// then the first table locale that prefixes the tag, then the first entry.
let localeOrder;
function localeData(locale){
  let record=data('locale',locale);
  if(record!==null)return record;
  if(localeOrder===undefined)localeOrder=data('meta','localeOrder');
  for(let i=0;i<localeOrder.length;i++){
    const name=localeOrder[i];
    if(locale.slice(0,name.length)===name&&(locale.length===name.length||locale[name.length]==='-'))
      return data('locale',name);
  }
  return data('locale',localeOrder[0]);
}
function localeDataName(locale){
  if(data('locale',locale)!==null)return locale;
  if(localeOrder===undefined)localeOrder=data('meta','localeOrder');
  for(let i=0;i<localeOrder.length;i++){
    const name=localeOrder[i];
    if(locale.slice(0,name.length)===name&&(locale.length===name.length||locale[name.length]==='-'))return name;
  }
  return localeOrder[0];
}
function currencyDigits(currency){
  if(currency==='JPY'||currency==='KRW'||currency==='VND'||currency==='ISK'||currency==='CLP'||
     currency==='KMF'||currency==='GNF'||currency==='PYG'||currency==='RWF')return 0;
  if(currency==='CLF'||currency==='BHD'||currency==='JOD'||currency==='KWD'||currency==='OMR'||currency==='TND')return 3;
  return 2;
}
function currencySymbol(currency,locale){
  const list=localeData(locale).currencies;
  for(let i=0;i<list.length;i++)if(list[i][0]===currency)return list[i][1];
  return currency;
}

// The Intl namespace object.
const Intl={};
tag(Intl,'Intl');
