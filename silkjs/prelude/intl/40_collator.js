// Intl.Collator and String.prototype.localeCompare (js_intl_collator.silk,
// QuickJS intl/collator.c). Comparing runs natively (intl_native_collator.silk,
// over the CLDR collation of intl_collation.silk); a Collator keeps its
// resolved settings packed into one number for it.
const COLLATOR_USAGE=['sort','search'];
const COLLATOR_SENSITIVITY=['base','accent','case','variant'];
const COLLATOR_CASE_FIRST=['upper','lower','false'];
const collatorSlots=slots();

function collationSupported(co,locale){return native('collationSupported',co,locale)}
function caseIndex(text){return text==='upper'?0:text==='lower'?1:2}

// InitializeCollator in the reference's order of option reads.
function collatorRecord(locales,options){
  const first=firstLocale(locales);
  const canonical=first===undefined?'':first;
  let locale=first===undefined?'en-US':stripExtensions(first);
  const keyText=key=>{const v=unicodeKey(canonical,key);return v===undefined?'':v};
  const keyPresent=key=>hasUnicodeKey(canonical,key);
  const keyNumeric=()=>unicodeKey(canonical,'kn')===undefined;
  let numeric=false,hasNumeric=false,caseFirst=2,hasCaseFirst=false,collation='default';
  if(keyPresent('kn')){hasNumeric=true;numeric=keyNumeric()}
  if(keyPresent('kf')){hasCaseFirst=true;caseFirst=caseIndex(keyText('kf'))}
  if(collationSupported(keyText('co'),locale))collation=keyText('co');
  const o=toOptions(options);
  stringOption(o,'localeMatcher',['lookup','best fit'],1);
  const usage=stringOption(o,'usage',COLLATOR_USAGE,0);
  const sensitivity=stringOption(o,'sensitivity',COLLATOR_SENSITIVITY,3);
  const punctuation=o.ignorePunctuation;
  const punctuationSet=punctuation!==undefined;
  const collationOption=o.collation;
  if(collationOption!==undefined){
    let text=toStr(collationOption);
    // The reference reads the value as a C string.
    const nul=text.indexOf('\0');
    if(nul!==-1)text=text.slice(0,nul);
    let valid=text.length>=3&&text.length<=8;
    for(let i=0;i<text.length&&valid;i++){
      const c=text.charCodeAt(i);
      if(!((c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)))valid=false;
    }
    if(!valid)throw new RangeErr('invalid collation option');
    if(collationSupported(text,locale))collation=text;
    else if(collationSupported(keyText('co'),locale))collation=keyText('co');
    else collation='default';
  }
  const numericOption=o.numeric;
  if(numericOption!==undefined){hasNumeric=true;numeric=!!numericOption}
  const caseFirstOption=o.caseFirst;
  if(caseFirstOption!==undefined){
    const text=toStr(caseFirstOption);
    if(text!=='upper'&&text!=='lower'&&text!=='false')throw new RangeErr('invalid caseFirst option');
    caseFirst=caseIndex(text);
    hasCaseFirst=true;
  }
  const packed=native('collatorResolve',locale,collation,usage,sensitivity,hasCaseFirst?caseFirst:-1,
    punctuationSet?(punctuation?1:0):-1,numeric?1:0);
  caseFirst=trunc(packed/4)%4;
  const ignorePunctuation=trunc(packed/32)%2===1;
  const kn=keyPresent('kn')&&hasNumeric&&numeric===keyNumeric();
  const kfText=keyText('kf');
  const kf=keyPresent('kf')&&hasCaseFirst&&(kfText===COLLATOR_CASE_FIRST[caseFirst]||(kfText===''&&caseFirst===2));
  const co=keyText('co')!==''&&keyText('co')===collation;
  if(kn||kf||co){
    locale+='-u';
    const keys=['co','kf','kn'],keep=[co,kf,kn];
    for(let i=0;i<3;i++){
      if(!keep[i])continue;
      locale+='-'+keys[i];
      const text=keyText(keys[i]);
      if(text!=='')locale+='-'+text;
    }
  }
  return {locale,usage,sensitivity,ignorePunctuation,collation,numeric,caseFirst,packed,bound:undefined};
}

function collatorOf(o){
  const r=collatorSlots.get(o);
  if(r===undefined)throw new TypeErr('incompatible Intl receiver');
  return r;
}

function Collator(locales,options){
  const record=collatorRecord(locales,options);
  const o=create(protoFrom(new.target,CollatorPrototype));
  collatorSlots.set(o,record);
  return o;
}
const CollatorPrototype={};
methods(CollatorPrototype,{
  get compare(){
    const r=collatorOf(this);
    if(r.bound===undefined){
      const packed=r.packed;
      r.bound=anonymous((x,y)=>native('collate',typeof x==='string'?x:toStr(x),typeof y==='string'?y:toStr(y),packed),2);
    }
    return r.bound;
  },
  resolvedOptions(){
    const r=collatorOf(this);
    const out={};
    const put=(name,value)=>define(out,name,{value,writable:true,enumerable:true,configurable:true});
    put('locale',r.locale);
    put('usage',COLLATOR_USAGE[r.usage]);
    put('sensitivity',COLLATOR_SENSITIVITY[r.sensitivity]);
    put('ignorePunctuation',r.ignorePunctuation);
    put('collation',r.collation);
    put('numeric',r.numeric);
    put('caseFirst',COLLATOR_CASE_FIRST[r.caseFirst]);
    return out;
  },
});
constructor(Collator,'Collator',0,CollatorPrototype);
method(Collator,'supportedLocalesOf',{supportedLocalesOf(locales,options){return supportedLocalesOf(locales,options)}}.supportedLocalesOf,1);

// localeCompare without options keeps the settings of the last locales it
// resolved (undefined or an ASCII string): resolving them again gives the same
// result, and comparing has no other effect.
const lastCompare={locales:undefined,packed:-1};
function cacheableLocales(locales){
  if(locales===undefined)return true;
  if(typeof locales!=='string')return false;
  for(let i=0;i<locales.length;i++)if(locales.charCodeAt(i)>=128)return false;
  return true;
}
method(Str.prototype,'localeCompare',{localeCompare(that,locales,options){
  if(typeof this==='string'&&typeof that==='string'&&options===undefined){
    const last=lastCompare;
    if(last.packed>=0&&last.locales===locales)return native('collate',this,that,last.packed);
    if(cacheableLocales(locales)){
      last.packed=-1;
      last.packed=collatorRecord(locales,undefined).packed;
      last.locales=locales;
      return native('collate',this,that,last.packed);
    }
  }
  const collator=new Collator(locales,options);
  const compare=collator.compare;
  if(this===undefined||this===null)throw new TypeErr('null or undefined are forbidden');
  return apply(compare,undefined,[toStr(this),toStr(that)]);
}}.localeCompare,1);
