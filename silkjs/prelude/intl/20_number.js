// Intl.NumberFormat and Intl.PluralRules, Number.prototype.toLocaleString
// and BigInt.prototype.toLocaleString (js_intl_numberformat.silk,
// js_intl_number_*.silk, js_intl_pluralrules.silk and intl_plural.silk).
// Option processing, rounding and the range forms follow ECMA-402 where the
// pinned engine predates it (option read order, roundingPriority, exact
// decimal rounding, the legacy constructor fallback); the locale patterns,
// compact and unit tables and plural rules are the engine's data.
//
// Shared helpers for the other Intl files:
//   numberFormatCreate(locales, options) -> NumberFormat record
//   numberFormatFormat(record, x) -> string
//   numberFormatToParts(record, x) -> array of {type, value}
//   pluralRulesCreate(locales, options) -> PluralRules record
//   pluralRulesSelect(record, n) -> 'zero', 'one', 'two', 'few', 'many' or 'other'
// x and n are any JavaScript values; they are converted as format() and
// select() convert them.

const NF_STYLES=['decimal','percent','currency','unit'];
const NF_CURRENCY_DISPLAY=['code','symbol','narrowSymbol','name'];
const NF_CURRENCY_SIGN=['standard','accounting'];
const NF_UNIT_DISPLAY=['short','narrow','long'];
const NF_NOTATION=['standard','scientific','engineering','compact'];
const NF_COMPACT=['short','long'];
const NF_GROUPING=['min2','auto','always','true','false'];
const NF_SIGN=['auto','never','always','exceptZero','negative'];
const NF_ROUNDING_MODE=['ceil','floor','expand','trunc','halfCeil','halfFloor','halfExpand','halfTrunc','halfEven'];
const NF_ROUNDING_PRIORITY=['auto','morePrecision','lessPrecision'];
const NF_TRAILING=['auto','stripIfInteger'];
const NF_INCREMENTS=[1,2,5,10,20,25,50,100,200,250,500,1000,2000,2500,5000];
const PLURAL_TYPES=['cardinal','ordinal'];
const PLURAL_CATEGORIES=['zero','one','two','few','many','other'];
// Rounding types.
const ROUND_FRACTION=0,ROUND_SIGNIFICANT=1,ROUND_MORE=2,ROUND_LESS=3;
// %Intl%.[[FallbackSymbol]] for the legacy constructor behaviour.
const NF_FALLBACK=Sym('IntlLegacyConstructedSymbol');
const strTrim=Str.prototype.trim;
const numberValueOf=Num.prototype.valueOf;
const bigValueOf=Big.prototype.valueOf;
// thisBigIntValue. BigInt.prototype.valueOf unwraps wrapper objects when the
// realm has the genuine method.
function thisBigIntValue(v){
  if(typeof v==='bigint')return v;
  if(isObject(v)&&bigValueOf!==O.prototype.valueOf)return apply(bigValueOf,v,[]);
  throw new TypeErr('BigInt value expected');
}

// Internal lists: null-prototype objects with a length, so appending never
// reaches an accessor that script code installed on Array.prototype.
function nfList(){const l=create(null);l.length=0;return l}
function nfPut(l,v){l[l.length]=v;l.length++}
// Appends to an array returned to script code.
function nfPutArray(a,v){define(a,a.length,{value:v,writable:true,enumerable:true,configurable:true})}
function nfZeros(n){let s='';for(let i=0;i<n;i++)s+='0';return s}
function nfHasInstance(ctor,proto,o){
  if(!isObject(o))return false;
  let p=getProto(o);
  while(p!==null){if(p===proto)return true;p=getProto(p)}
  return false;
}

// Locale data selection: CLDR spelling lookup with parent fallback
// (intl_cldr_locale lookup), keys lower case.
function nfCldrTruncate(locale){
  for(let at=0;at+2<locale.length;at++)if(locale[at]==='-'&&locale[at+2]==='-')return locale.slice(0,at);
  return locale;
}
function nfCldrParent(tag){const i=tag.lastIndexOf('-');return i<=0?'':tag.slice(0,i)}
function nfCldrFind(table,locale){
  let tag=lower(nfCldrTruncate(locale));
  while(tag!==''){
    const v=data(table,tag);
    if(v!==null)return {tag,value:v};
    tag=nfCldrParent(tag);
  }
  return undefined;
}
const defaultNumberingCache=create(null);
function nfDefaultNumbering(locale){
  let v=defaultNumberingCache[locale];
  if(v===undefined){
    const found=nfCldrFind('numbering',locale);
    v=found!==undefined&&isValidNumberingSystem(found.value)?found.value:'latn';
    defaultNumberingCache[locale]=v;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Mathematical values: {k: 0 finite | 1 infinity | 2 NaN, s: negative,
// c: BigInt coefficient, e: power of ten}.

const BIG0=Big(0),BIG1=Big(1),BIG2=Big(2),BIG10=Big(10);
const POW10=[BIG1];
function nfPow10(n){
  if(n<64){
    while(POW10.length<=n)POW10[POW10.length]=POW10[POW10.length-1]*BIG10;
    return POW10[n];
  }
  return BIG10**Big(n);
}
function nfBigText(c){return ''+c}
function mvSpecial(k,s){return {k,s,c:BIG0,e:0}}
// A decimal literal: digits, optional fraction, optional exponent, no sign.
function nfDigitsOnly(s){
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c<48||c>57)return false}
  return true;
}
function nfParseDecimal(s,neg){
  let at=s.indexOf('e');
  if(at===-1)at=s.indexOf('E');
  let mant=s,exp=0;
  if(at!==-1){
    mant=s.slice(0,at);
    let es=s.slice(at+1),eneg=false;
    if(es[0]==='+'||es[0]==='-'){eneg=es[0]==='-';es=es.slice(1)}
    if(es===''||!nfDigitsOnly(es))return undefined;
    let first=0;
    while(first<es.length-1&&es[first]==='0')first++;
    exp=es.length-first>9?1e9:Num(es);
    if(eneg)exp=-exp;
  }
  const dot=mant.indexOf('.');
  const int=dot===-1?mant:mant.slice(0,dot),frac=dot===-1?'':mant.slice(dot+1);
  if(int===''&&frac==='')return undefined;
  if(!nfDigitsOnly(int)||!nfDigitsOnly(frac))return undefined;
  return {k:0,s:neg,c:Big(int+frac),e:exp-frac.length};
}
function mvFromNumber(x){
  if(x!==x)return mvSpecial(2,false);
  if(x===1/0)return mvSpecial(1,false);
  if(x===-1/0)return mvSpecial(1,true);
  if(x===0)return {k:0,s:1/x<0,c:BIG0,e:0};
  const a=abs(x);
  if(a<=9007199254740991&&trunc(a)===a)return {k:0,s:x<0,c:Big(a),e:0};
  return nfParseDecimal(''+a,x<0);
}
function mvFromBigInt(b){
  const neg=b<BIG0;
  let text=nfBigText(neg?-b:b),exp=0,end=text.length;
  while(end>1&&text[end-1]==='0'){end--;exp++}
  return {k:0,s:neg,c:end===text.length?(neg?-b:b):Big(text.slice(0,end)),e:exp};
}
// StringIntlMV (ToIntlMathematicalValue on a string).
function mvFromString(str){
  const s=apply(strTrim,str,[]);
  if(s==='')return {k:0,s:false,c:BIG0,e:0};
  const c1=s.length>1?s[1]:'';
  if(s[0]==='0'&&(c1==='x'||c1==='X'||c1==='o'||c1==='O'||c1==='b'||c1==='B')){
    let b;
    try{b=Big(s)}catch(err){return mvSpecial(2,false)}
    return mvFromBigInt(b);
  }
  let neg=false,body=s;
  if(s[0]==='+'||s[0]==='-'){neg=s[0]==='-';body=s.slice(1)}
  if(body==='Infinity')return mvSpecial(1,neg);
  const mv=nfParseDecimal(body,neg);
  if(mv===undefined)return mvSpecial(2,false);
  const rounded=Num(s);
  if(rounded===1/0||rounded===-1/0)return mvSpecial(1,neg);
  if(rounded===0)return {k:0,s:neg,c:BIG0,e:0};
  return mv;
}
// ToPrimitive with hint number.
function nfToPrimitive(v){
  if(!isObject(v))return v;
  const exotic=v[toPrimitive];
  if(exotic!==undefined&&exotic!==null){
    if(!callable(exotic))throw new TypeErr('Symbol.toPrimitive is not a function');
    const r=apply(exotic,v,['number']);
    if(isObject(r))throw new TypeErr('cannot convert object to primitive value');
    return r;
  }
  let f=v.valueOf;
  if(callable(f)){const r=apply(f,v,[]);if(!isObject(r))return r}
  f=v.toString;
  if(callable(f)){const r=apply(f,v,[]);if(!isObject(r))return r}
  throw new TypeErr('cannot convert object to primitive value');
}
function toIntlMV(value){
  const p=nfToPrimitive(value);
  if(typeof p==='bigint')return mvFromBigInt(p);
  if(typeof p==='string')return mvFromString(p);
  return mvFromNumber(toNum(p));
}
function mvMagnitude(c,e){return nfBigText(c).length-1+e}

// GetUnsignedRoundingMode: 0 zero, 1 infinity, 2 half-zero,
// 3 half-infinity, 4 half-even.
function unsignedRounding(mode,neg){
  switch(mode){
    case 0:return neg?0:1;
    case 1:return neg?1:0;
    case 2:return 1;
    case 3:return 0;
    case 4:return neg?2:3;
    case 5:return neg?3:2;
    case 6:return 3;
    case 7:return 2;
  }
  return 4;
}
// The integer n for which n*inc*10^k is c*10^e rounded by urm.
function nfRoundTo(c,e,k,inc,urm){
  let num,den;
  if(e>=k){num=c*nfPow10(e-k);den=inc}else{num=c;den=inc*nfPow10(k-e)}
  const n=num/den,r=num%den;
  if(r===BIG0)return n;
  const twice=r*BIG2;
  let up;
  if(urm===0)up=false;
  else if(urm===1)up=true;
  else if(urm===2)up=twice>den;
  else if(urm===3)up=twice>=den;
  else up=twice>den||(twice===den&&(n&BIG1)===BIG1);
  return up?n+BIG1:n;
}
function nfCutZeros(m,cut){
  if(m.indexOf('.')===-1)return m;
  let end=m.length;
  while(cut>0&&m[end-1]==='0'){end--;cut--}
  if(m[end-1]==='.')end--;
  return m.slice(0,end);
}
// ToRawPrecision.
function rawPrecision(c,e,minP,maxP,urm){
  const p=maxP;
  let m,ex,n;
  if(c===BIG0){m=nfZeros(p);ex=0;n=BIG0}
  else{
    ex=mvMagnitude(c,e);
    n=nfRoundTo(c,e,ex-p+1,BIG1,urm);
    if(n===nfPow10(p)){n=nfPow10(p-1);ex++}
    m=nfBigText(n);
  }
  const mag=ex-p+1;
  let int;
  if(ex>=p-1){m+=nfZeros(ex-p+1);int=ex+1}
  else if(ex>=0){m=m.slice(0,ex+1)+'.'+m.slice(ex+1);int=ex+1}
  else{m='0.'+nfZeros(-(ex+1))+m;int=1}
  if(maxP>minP)m=nfCutZeros(m,maxP-minP);
  return {m,int,mag,c:n,e:mag};
}
// ToRawFixed.
function rawFixed(c,e,minF,maxF,inc,urm){
  const f=maxF;
  const big=Big(inc);
  const n=c===BIG0?BIG0:nfRoundTo(c,e,-f,big,urm)*big;
  let m=n===BIG0?'0':nfBigText(n),int;
  if(f!==0){
    let k=m.length;
    if(k<=f){m=nfZeros(f+1-k)+m;k=f+1}
    const a=m.slice(0,k-f);
    m=a+'.'+m.slice(k-f);
    int=a.length;
  }else int=m.length;
  m=nfCutZeros(m,maxF-minF);
  return {m,int,mag:-f,c:n,e:-f};
}
// FormatNumericToString on |x| = c*10^e; neg selects the rounding direction.
function formatDigits(r,c,e,neg){
  const urm=unsignedRounding(r.roundingMode,neg);
  let res;
  if(r.roundingType===ROUND_SIGNIFICANT)res=rawPrecision(c,e,r.minimumSignificantDigits,r.maximumSignificantDigits,urm);
  else if(r.roundingType===ROUND_FRACTION)res=rawFixed(c,e,r.minimumFractionDigits,r.maximumFractionDigits,r.roundingIncrement,urm);
  else{
    const s=rawPrecision(c,e,r.minimumSignificantDigits,r.maximumSignificantDigits,urm);
    const f=rawFixed(c,e,r.minimumFractionDigits,r.maximumFractionDigits,r.roundingIncrement,urm);
    if(r.roundingType===ROUND_MORE)res=s.mag<=f.mag?s:f;
    else res=s.mag<=f.mag?f:s;
  }
  let m=res.m;
  if(r.trailingZeroDisplay===1){
    const dot=m.indexOf('.');
    if(dot!==-1){
      let zero=true;
      for(let i=dot+1;i<m.length;i++)if(m[i]!=='0'){zero=false;break}
      if(zero)m=m.slice(0,dot);
    }
  }
  if(res.int<r.minimumIntegerDigits)m=nfZeros(r.minimumIntegerDigits-res.int)+m;
  return {m,c:res.c,e:res.e};
}

// ---------------------------------------------------------------------------
// Option processing.

function isWellFormedCurrency(s){
  if(s.length!==3)return false;
  for(let i=0;i<3;i++){const c=s.charCodeAt(i)|32;if(c<97||c>122)return false}
  return true;
}
const simpleUnitSet=create(null);
for(let i=0;i<SIMPLE_UNITS.length;i++)simpleUnitSet[SIMPLE_UNITS[i]]=true;
function isWellFormedUnit(unit){
  if(simpleUnitSet[unit]===true)return true;
  const at=unit.indexOf('-per-');
  if(at===-1)return false;
  return simpleUnitSet[unit.slice(0,at)]===true&&simpleUnitSet[unit.slice(at+5)]===true;
}
// type: "(3*8alphanum) *("-" (3*8alphanum))".
function isNumberingSystemType(s){
  const parts=split(s,'-');
  for(let i=0;i<parts.length;i++){
    const p=parts[i];
    if(p.length<3||p.length>8)return false;
    for(let j=0;j<p.length;j++){
      const c=p.charCodeAt(j),l=c|32;
      if(!((c>=48&&c<=57)||(l>=97&&l<=122)))return false;
    }
  }
  return true;
}
// GetOption with type string and no list.
function nfStringOption(options,prop){
  const v=options[prop];
  return v===undefined?undefined:toStr(v);
}
// SetNumberFormatDigitOptions.
function nfDigitOptions(r,options,mnfdDefault,mxfdDefault,notation){
  const mnid=defaultNumber(options.minimumIntegerDigits,1,21,1);
  const mnfd=options.minimumFractionDigits;
  const mxfd=options.maximumFractionDigits;
  const mnsd=options.minimumSignificantDigits;
  const mxsd=options.maximumSignificantDigits;
  r.minimumIntegerDigits=mnid;
  const inc=defaultNumber(options.roundingIncrement,1,5000,1);
  if(!contains(NF_INCREMENTS,inc))throw new RangeErr('invalid roundingIncrement');
  const mode=stringOption(options,'roundingMode',NF_ROUNDING_MODE,6);
  const priority=stringOption(options,'roundingPriority',NF_ROUNDING_PRIORITY,0);
  const trailing=stringOption(options,'trailingZeroDisplay',NF_TRAILING,0);
  if(inc!==1)mxfdDefault=mnfdDefault;
  r.roundingIncrement=inc;
  r.roundingMode=mode;
  r.trailingZeroDisplay=trailing;
  const hasSd=mnsd!==undefined||mxsd!==undefined;
  const hasFd=mnfd!==undefined||mxfd!==undefined;
  let needSd=true,needFd=true;
  if(priority===0){
    needSd=hasSd;
    if(needSd||(!hasFd&&notation===3))needFd=false;
  }
  if(needSd){
    if(hasSd){
      r.minimumSignificantDigits=defaultNumber(mnsd,1,21,1);
      r.maximumSignificantDigits=defaultNumber(mxsd,r.minimumSignificantDigits,21,21);
    }else{r.minimumSignificantDigits=1;r.maximumSignificantDigits=21}
  }
  if(needFd){
    if(hasFd){
      let lo=defaultNumber(mnfd,0,100,undefined),hi=defaultNumber(mxfd,0,100,undefined);
      if(lo===undefined)lo=min(mnfdDefault,hi);
      else if(hi===undefined)hi=max(mxfdDefault,lo);
      else if(lo>hi)throw new RangeErr('minimumFractionDigits is greater than maximumFractionDigits');
      r.minimumFractionDigits=lo;r.maximumFractionDigits=hi;
    }else{r.minimumFractionDigits=mnfdDefault;r.maximumFractionDigits=mxfdDefault}
  }
  if(!needSd&&!needFd){
    r.minimumFractionDigits=0;r.maximumFractionDigits=0;
    r.minimumSignificantDigits=1;r.maximumSignificantDigits=2;
    r.roundingType=ROUND_MORE;r.roundingPriority=1;
  }else if(priority===0){
    r.roundingType=needSd?ROUND_SIGNIFICANT:ROUND_FRACTION;r.roundingPriority=0;
  }else{
    r.roundingType=priority===1?ROUND_MORE:ROUND_LESS;r.roundingPriority=priority;
  }
  if(inc!==1){
    if(r.roundingType!==ROUND_FRACTION)throw new TypeErr('roundingIncrement requires fraction digit rounding');
    if(r.maximumFractionDigits!==r.minimumFractionDigits)
      throw new RangeErr('maximumFractionDigits must equal minimumFractionDigits with roundingIncrement');
  }
}
// The raw value of the nu keyword of a canonical tag, valid or not.
function nfRawNumbering(locale){
  if(!hasUnicodeKey(locale,'nu'))return undefined;
  const u=findUExtension(locale);
  const parts=split(locale.slice(u+3),'-');
  for(let i=0;i<parts.length;i++){
    if(parts[i]!=='nu')continue;
    const values=nfList();
    for(let j=i+1;j<parts.length;j++){
      if(parts[j].length===1||parts[j].length===2)break;
      nfPut(values,parts[j]);
    }
    return values.length?join(values,'-'):undefined;
  }
  return undefined;
}
// ResolveLocale for the nu keyword: the locale without extensions, plus
// -u-nu-<value> when the keyword is supported and not overridden.
// The result is pure in its inputs: keep it per requested tag and option.
const numberingResolved=create(null);
let numberingResolvedCount=0;
function resolveNumbering(r,requested,optionSystem){
  const key=requested+'\u0001'+optionSystem;
  let v=numberingResolved[key];
  if(v===undefined){
    v=resolveNumberingUncached(requested,optionSystem);
    if(numberingResolvedCount++<256)numberingResolved[key]=v;
  }
  r.locale=v.locale;r.dataLocale=v.dataLocale;r.numberingSystem=v.numberingSystem;
}
function resolveNumberingUncached(requested,optionSystem){
  let base='en-US',ext;
  if(requested!==undefined){
    base=stripExtensions(requested);
    ext=nfRawNumbering(requested);
    if(ext!==undefined&&!isValidNumberingSystem(ext))ext=undefined;
  }
  let system=ext,keep=ext!==undefined;
  // The option accepts every known system (the engine's
  // js_intl_string_to_numbering_system); the keyword only valid ones.
  if(optionSystem!==undefined&&contains(NUMBERING_SYSTEMS,optionSystem)){
    if(optionSystem!==ext)keep=false;
    system=optionSystem;
  }
  if(system===undefined)system=nfDefaultNumbering(base);
  return {locale:keep?base+'-u-nu-'+ext:base,dataLocale:base,numberingSystem:system};
}

function newNumberRecord(){
  return {locale:'en-US',dataLocale:'en-US',numberingSystem:'latn',style:0,currency:undefined,currencyDisplay:1,
    currencySign:0,unit:undefined,unitDisplay:0,minimumIntegerDigits:1,minimumFractionDigits:undefined,
    maximumFractionDigits:undefined,minimumSignificantDigits:undefined,maximumSignificantDigits:undefined,
    roundingType:ROUND_FRACTION,roundingPriority:0,roundingIncrement:1,roundingMode:6,trailingZeroDisplay:0,
    useGrouping:1,notation:0,compactDisplay:0,signDisplay:0,boundFormat:undefined,
    derived:{fastSpec:undefined,fastParts:undefined,fastPartsSpec:undefined}};
}
// InitializeNumberFormat.
function initNumberFormat(r,locales,options){
  const requested=typeof locales==='string'?canonicalizeOne(locales):localeList(locales)[0];
  options=toOptions(options);
  stringOption(options,'localeMatcher',['lookup','best fit'],1);
  const ns=nfStringOption(options,'numberingSystem');
  if(ns!==undefined&&!isNumberingSystemType(ns))throw new RangeErr('invalid numberingSystem');
  resolveNumbering(r,requested,ns);
  // SetNumberFormatUnitOptions.
  const style=stringOption(options,'style',NF_STYLES,0);
  r.style=style;
  const currency=nfStringOption(options,'currency');
  if(currency===undefined){
    if(style===2)throw new TypeErr('currency is required with currency style');
  }else if(!isWellFormedCurrency(currency))throw new RangeErr('invalid currency code');
  const currencyDisplay=stringOption(options,'currencyDisplay',NF_CURRENCY_DISPLAY,1);
  const currencySign=stringOption(options,'currencySign',NF_CURRENCY_SIGN,0);
  const unit=nfStringOption(options,'unit');
  if(unit===undefined){
    if(style===3)throw new TypeErr('unit is required with unit style');
  }else if(!isWellFormedUnit(unit))throw new RangeErr('invalid unit identifier');
  const unitDisplay=stringOption(options,'unitDisplay',NF_UNIT_DISPLAY,0);
  if(style===2){r.currency=upper(currency);r.currencyDisplay=currencyDisplay;r.currencySign=currencySign}
  if(style===3){r.unit=unit;r.unitDisplay=unitDisplay}
  const notation=stringOption(options,'notation',NF_NOTATION,0);
  r.notation=notation;
  let mnfdDefault,mxfdDefault;
  if(style===2&&notation===0){mnfdDefault=currencyDigits(r.currency);mxfdDefault=mnfdDefault}
  else{mnfdDefault=0;mxfdDefault=style===1?0:3}
  nfDigitOptions(r,options,mnfdDefault,mxfdDefault,notation);
  const compactDisplay=stringOption(options,'compactDisplay',NF_COMPACT,0);
  if(notation===3)r.compactDisplay=compactDisplay;
  const fallback=notation===3?0:1;
  const g=options.useGrouping;
  if(g===undefined)r.useGrouping=fallback;
  else if(g===true)r.useGrouping=2;
  else if(!g)r.useGrouping=false;
  else{
    const s=toStr(g);
    if(s==='true'||s==='false')r.useGrouping=fallback;
    else{
      const i=indexOf(NF_GROUPING,s);
      if(i===-1||i>2)throw new RangeErr('invalid useGrouping');
      r.useGrouping=i;
    }
  }
  r.signDisplay=stringOption(options,'signDisplay',NF_SIGN,0);
  return r;
}

// ---------------------------------------------------------------------------
// Rendering (js_intl_number_render.silk). Parts are [type, value] pairs.

// Unit patterns (js_intl_number_render_units.silk): locale, unit, short,
// short one, narrow, long, long one.
const UNIT_PATTERNS=[
  ['en','percent','{number}%','','{number}%','{number} percent',''],
  ['en','kilometer-per-hour','{number} km/h','','{number}km/h','{number} kilometers per hour',''],
  ['en','day','{number} days','{number} day','{number}d','{number} days','{number} day'],
  ['en','hour','{number} hr','','{number}h','{number} hours','{number} hour'],
  ['en','minute','{number} min','','{number}m','{number} minutes','{number} minute'],
  ['en','second','{number} sec','','{number}s','{number} seconds','{number} second'],
  ['en','week','{number} wks','{number} wk','{number}w','{number} weeks','{number} week'],
  ['en','month','{number} mths','{number} mth','{number}m','{number} months','{number} month'],
  ['en','year','{number} yrs','{number} yr','{number}y','{number} years','{number} year'],
  ['en-GB','hour','{number} hr','','{number}h','{number} hours','{number} hour'],
  ['en-GB','minute','{number} mins','{number} min','{number}m','{number} minutes','{number} minute'],
  ['en-GB','second','{number} secs','{number} sec','{number}s','{number} seconds','{number} second'],
  ['de','kilometer-per-hour','{number} km/h','','{number} km/h','{number} Kilometer pro Stunde',''],
  ['de','hour','{number} Std.','','{number}h','{number} Stunden','{number} Stunde'],
  ['de','minute','{number} Min.','','{number} Min.','{number} Minuten','{number} Minute'],
  ['de','second','{number} Sek.','','{number} Sek.','{number} Sekunden','{number} Sekunde'],
  ['ja','kilometer-per-hour','{number} km/h','','{number}km/h','時速 {number} キロメートル',''],
  ['ja','hour','{number} 時間','','{number}h','{number} 時間',''],
  ['ja','minute','{number} 分','','{number}m','{number} 分',''],
  ['ja','second','{number} 秒','','{number}s','{number} 秒',''],
  ['ko','kilometer-per-hour','{number}km/h','','{number}km/h','시속 {number}킬로미터',''],
  ['zh','kilometer-per-hour','{number} 公里/小時','','{number}公里/小時','每小時 {number} 公里',''],
  ['zh','hour','{number}小时','','{number}h','{number}小时',''],
  ['zh','minute','{number}分钟','','{number}m','{number}分钟',''],
  ['zh','second','{number}秒','','{number}s','{number}秒',''],
  ['zh-Hant','hour','{number} 小時','','{number}h','{number} 小時',''],
  ['zh-Hant','minute','{number} 分鐘','','{number}m','{number} 分鐘',''],
  ['zh-Hant','second','{number} 秒','','{number}s','{number} 秒',''],
];
function unitPattern(locale,unit,display,one){
  let row;
  for(let i=0;i<UNIT_PATTERNS.length&&row===undefined;i++)
    if(UNIT_PATTERNS[i][0]===locale&&UNIT_PATTERNS[i][1]===unit)row=UNIT_PATTERNS[i];
  for(let i=0;i<UNIT_PATTERNS.length&&row===undefined;i++){
    const name=UNIT_PATTERNS[i][0];
    if(UNIT_PATTERNS[i][1]===unit&&locale.slice(0,name.length)===name&&
       (locale.length===name.length||locale[name.length]==='-'))row=UNIT_PATTERNS[i];
  }
  if(row===undefined)return undefined;
  if(display===1)return row[4];
  if(display===2)return one&&row[6]!==''?row[6]:row[5];
  return one&&row[3]!==''?row[3]:row[2];
}
function nfAddPart(parts,type,value){if(value!=='')nfPut(parts,[type,value])}
// An affix of the number: the spaces next to the number are a literal,
// the rest is one part of the given type.
function nfIsSpace(ch){return ch===' '||ch==='\u00a0'}
function nfAddAffix(parts,text,type,prefix){
  if(prefix){
    let end=text.length;
    while(end>0&&nfIsSpace(text[end-1]))end--;
    nfAddPart(parts,type,text.slice(0,end));
    nfAddPart(parts,'literal',text.slice(end));
  }else{
    let start=0;
    while(start<text.length&&nfIsSpace(text[start]))start++;
    nfAddPart(parts,'literal',text.slice(0,start));
    nfAddPart(parts,type,text.slice(start));
  }
}
function nfAddGrouped(parts,integer,r,loc){
  const n=integer.length;
  const last=loc.groupSize[0]||3;
  const next=loc.groupSize[1]||last;
  if(r.useGrouping===false||n<=last||(r.useGrouping===0&&n-last<2)){nfAddPart(parts,'integer',integer);return}
  let first=(n-last)%next;
  if(first===0)first=next;
  let at=0,size=first;
  while(at<n){
    if(at!==0)nfAddPart(parts,'group',loc.symbols.group);
    nfAddPart(parts,'integer',integer.slice(at,at+size));
    at+=size;
    size=n-at===last?last:next;
  }
}
// The digits of a formatted string m ("123.45") as number parts.
function nfAddNumber(parts,m,r,loc){
  const dot=m.indexOf('.');
  nfAddGrouped(parts,dot===-1?m:m.slice(0,dot),r,loc);
  if(dot!==-1){
    nfAddPart(parts,'decimal',loc.symbols.decimal);
    nfAddPart(parts,'fraction',m.slice(dot+1));
  }
}
// Like the engine, every display but code shows the locale's symbol.
function currencyText(r,locale){
  return r.currencyDisplay===0?r.currency:currencySymbol(r.currency,locale);
}
// ComputeExponentForMagnitude.
function exponentFor(r,loc,magnitude){
  if(r.notation===1)return magnitude;
  if(r.notation===2)return floor(magnitude/3)*3;
  if(r.notation!==3||magnitude<3)return 0;
  const list=loc.compact;
  let best=0;
  for(let i=0;i<list.length;i++){
    const row=list[i];
    if(row[0]<=magnitude&&(r.compactDisplay===1?row[2]:row[1])&&row[0]>best)best=row[0];
  }
  return best;
}
function compactPattern(r,loc,exponent){
  const list=loc.compact;
  for(let i=0;i<list.length;i++)if(list[i][0]===exponent)return r.compactDisplay===1?list[i][2]:list[i][1];
  return undefined;
}
// The parts of x (a mathematical value) and its rounded magnitude.
const localeDataCache=create(null);
function numberLocaleData(locale){
  let v=localeDataCache[locale];
  if(v===undefined)v=localeDataCache[locale]=localeData(locale);
  return v;
}
function partitionNumber(r,x){
  const loc=numberLocaleData(r.dataLocale);
  const sym=loc.symbols;
  let parts=nfList();
  let neg=x.s,zero=false,exponent=0,m,rounded;
  if(x.k===1||x.k===2){
    // Infinity and NaN: the sign and the symbol alone, without the style's
    // pattern (js_intl_number_render.silk).
    const sd=r.signDisplay;
    if(sd===2||(sd===3&&x.k!==2))nfAddPart(parts,neg?'minusSign':'plusSign',neg?sym.minusSign:sym.plusSign);
    else if(neg&&(sd===0||sd===4))nfAddPart(parts,'minusSign',sym.minusSign);
    nfAddPart(parts,x.k===2?'nan':'infinity',x.k===2?sym.nan:sym.infinity);
    return parts;
  }
  if(x.k===0){
    let c=x.c,e=x.e;
    if(r.style===1&&c!==BIG0)e+=2;
    if(r.notation!==0&&c!==BIG0){
      const magnitude=mvMagnitude(c,e);
      exponent=exponentFor(r,loc,magnitude);
      let res=formatDigits(r,c,e-exponent,neg);
      // Compact notation keeps the scale picked before rounding, as the
      // the original Silk engine does (999.7M formats as 1000M).
      if(r.notation!==3&&res.c!==BIG0&&mvMagnitude(res.c,res.e)!==magnitude-exponent){
        exponent=exponentFor(r,loc,magnitude+1);
        res=formatDigits(r,c,e-exponent,neg);
      }
      rounded=res;
    }else rounded=formatDigits(r,c,e,neg);
    m=rounded.m;
    zero=rounded.c===BIG0;
  }
  // Sign selection (GetNumberFormatPattern).
  let sign=0;// 0 none, 1 minus (negative pattern), 2 plus
  const nan=x.k===2,sd=r.signDisplay;
  if(sd===0)sign=neg&&!nan?1:0;
  else if(sd===2)sign=neg&&!nan?1:2;
  else if(sd===3)sign=nan||zero?0:neg?1:2;
  else if(sd===4)sign=neg&&!zero&&!nan?1:0;
  const pats=loc.patterns;
  let pattern;
  if(r.style===1)pattern=sign===1?pats.pctNeg:pats.pctPos;
  else if(r.style===2){
    if(r.currencySign===1)pattern=sign===1?pats.accNeg:pats.accPos;
    else pattern=sign===1?pats.curNeg:pats.curPos;
  }else pattern=sign===1?pats.decNeg:pats.decPos;
  if(sign===2)nfAddPart(parts,'plusSign',sym.plusSign);
  let at=0;
  while(at<pattern.length){
    if(pattern.slice(at,at+8)==='{number}'){
      if(x.k===1)nfAddPart(parts,'infinity',sym.infinity);
      else if(x.k===2)nfAddPart(parts,'nan',sym.nan);
      else if(r.notation===1||r.notation===2){
        nfAddNumber(parts,m,r,loc);
        nfAddPart(parts,'exponentSeparator','E');
        if(exponent<0)nfAddPart(parts,'exponentMinusSign',sym.minusSign);
        nfAddPart(parts,'exponentInteger',''+abs(exponent));
      }else if(r.notation===3&&exponent!==0){
        const cp=compactPattern(r,loc,exponent);
        const at0=cp.indexOf('{0}');
        nfAddAffix(parts,cp.slice(0,at0),'compact',true);
        nfAddNumber(parts,m,r,loc);
        nfAddAffix(parts,cp.slice(at0+3),'compact',false);
      }else nfAddNumber(parts,m,r,loc);
      at+=8;
    }else if(pattern.slice(at,at+10)==='{plusSign}'){
      if(sign===2)nfAddPart(parts,'plusSign',sym.plusSign);
      at+=10;
    }else if(pattern.slice(at,at+11)==='{minusSign}'){
      if(sign===1)nfAddPart(parts,'minusSign',sym.minusSign);
      at+=11;
    }else if(pattern.slice(at,at+13)==='{percentSign}'){
      nfAddPart(parts,'percentSign',sym.percentSign);
      at+=13;
    }else if(pattern.slice(at,at+10)==='{currency}'){
      nfAddPart(parts,'currency',currencyText(r,r.dataLocale));
      at+=10;
    }else{
      let end=at+1;
      while(end<pattern.length&&pattern[end]!=='{')end++;
      nfAddPart(parts,'literal',pattern.slice(at,end));
      at=end;
    }
  }
  if(r.style===3&&x.k===0&&r.notation!==3)parts=unitParts(parts,m,r,rounded);
  const ns=r.numberingSystem;
  if(ns!=='latn'){
    for(let i=0;i<parts.length;i++){
      const t=parts[i][0];
      if(t==='integer'||t==='fraction'||t==='exponentInteger')parts[i][1]=localizeDigits(parts[i][1],ns);
    }
  }
  return parts;
}
// Wraps the signed number parts in the unit pattern.
function unitParts(inner,m,r,rounded){
  const one=m==='1';
  const pattern=unitPattern(r.dataLocale,r.unit,r.unitDisplay,one);
  const parts=nfList();
  if(pattern===undefined){
    for(let i=0;i<inner.length;i++)nfPut(parts,inner[i]);
    nfAddPart(parts,'literal',' ');
    nfAddPart(parts,'unit',r.unit);
    return parts;
  }
  const at=pattern.indexOf('{number}');
  nfAddAffix(parts,pattern.slice(0,at),'unit',true);
  for(let i=0;i<inner.length;i++)nfPut(parts,inner[i]);
  nfAddAffix(parts,pattern.slice(at+8),'unit',false);
  return parts;
}
function partsText(parts){
  let s='';
  for(let i=0;i<parts.length;i++)s+=parts[i][1];
  return s;
}
function partsArray(parts,source){
  const out=[];
  for(let i=0;i<parts.length;i++){
    // Literal properties are defined, never set, like CreateDataProperty.
    nfPutArray(out,source===undefined?{type:parts[i][0],value:parts[i][1]}:{type:parts[i][0],value:parts[i][1],source:source[i]});
  }
  return out;
}

// formatRange and formatRangeToParts (js_intl_number_range.silk).
function rangeValues(x,y){
  if(x===undefined||y===undefined)throw new TypeErr('start and end must be defined');
  const a=toIntlMV(x),b=toIntlMV(y);
  if(a.k===2||b.k===2)throw new RangeErr('cannot format a range with NaN');
  return [a,b];
}
function nfSamePart(a,b){return a[0]===b[0]&&a[1]===b[1]}
function rangeSeparator(r,spaced){
  if(r.dataLocale.slice(0,2)==='pt')return ' - ';
  return spaced?' – ':'–';
}
function formatRangeString(r,x,y){
  const [a,b]=rangeValues(x,y);
  const sp=partitionNumber(r,a),ep=partitionNumber(r,b);
  const st=partsText(sp),et=partsText(ep);
  if(st===et)return '~'+st;
  let prefix=0;
  while(prefix<sp.length&&prefix<ep.length&&nfSamePart(sp[prefix],ep[prefix]))prefix++;
  let suffix=0;
  while(suffix<sp.length-prefix&&suffix<ep.length-prefix&&nfSamePart(sp[sp.length-1-suffix],ep[ep.length-1-suffix]))suffix++;
  let sharePrefix=false,shareSuffix=false;
  for(let i=0;i<prefix;i++){const t=sp[i][0];if(t==='plusSign'||t==='minusSign')sharePrefix=true}
  for(let i=0;i<suffix;i++){const t=sp[sp.length-suffix+i][0];if(t==='currency'||t==='percentSign'||t==='unit')shareSuffix=true}
  let out='',first=0,startEnd=sp.length,endEnd=ep.length;
  if(sharePrefix){for(let i=0;i<prefix;i++)out+=sp[i][1];first=prefix}
  if(shareSuffix){startEnd-=suffix;endEnd-=suffix}
  for(let i=first;i<startEnd;i++)out+=sp[i][1];
  out+=rangeSeparator(r,!sharePrefix&&!shareSuffix&&r.style!==0);
  for(let i=first;i<endEnd;i++)out+=ep[i][1];
  if(shareSuffix)for(let i=sp.length-suffix;i<sp.length;i++)out+=sp[i][1];
  return out;
}
function formatRangeParts(r,x,y){
  const [a,b]=rangeValues(x,y);
  const sp=partitionNumber(r,a),ep=partitionNumber(r,b);
  let equal=sp.length===ep.length;
  for(let i=0;equal&&i<sp.length;i++)if(!nfSamePart(sp[i],ep[i]))equal=false;
  const parts=nfList(),sources=nfList();
  if(equal&&sp.length>0){
    nfPut(parts,['approximatelySign','~']);nfPut(sources,'shared');
    for(let i=0;i<sp.length;i++){nfPut(parts,sp[i]);nfPut(sources,'shared')}
  }else{
    for(let i=0;i<sp.length;i++){nfPut(parts,sp[i]);nfPut(sources,'startRange')}
    nfPut(parts,['literal',rangeSeparator(r,true)]);nfPut(sources,'shared');
    for(let i=0;i<ep.length;i++){nfPut(parts,ep[i]);nfPut(sources,'endRange')}
  }
  return partsArray(parts,sources);
}

// ---------------------------------------------------------------------------
// Intl.NumberFormat.

const NumberSlots=slots();
function NumberFormat(locales,options){
  const proto=protoFrom(new.target===undefined?NumberFormat:new.target,NumberFormatProto);
  const object=create(proto);
  NumberSlots.set(object,numberFormatCreate(locales,options));
  if(new.target===undefined&&nfHasInstance(NumberFormat,NumberFormatProto,this)){
    define(this,NF_FALLBACK,{value:object,writable:false,enumerable:false,configurable:false});
    return this;
  }
  return object;
}
const NumberFormatProto={};
// UnwrapNumberFormat.
function thisNumberFormat(nf){
  if(!isObject(nf))throw new TypeErr('NumberFormat object expected');
  let r=NumberSlots.get(nf);
  if(r===undefined&&nfHasInstance(NumberFormat,NumberFormatProto,nf))r=NumberSlots.get(nf[NF_FALLBACK]);
  if(r===undefined)throw new TypeErr('NumberFormat object expected');
  return r;
}
// Records for the common forms (no options, no or a string locale) are
// shared templates: each formatter inherits from one.
const numberTemplates=create(null);
function numberFormatCreate(locales,options){
  if(options===undefined&&(locales===undefined||typeof locales==='string')){
    const key=locales===undefined?'':'='+locales;
    let t=numberTemplates[key];
    if(t===undefined)t=numberTemplates[key]=initNumberFormat(newNumberRecord(),locales,undefined);
    return create(t);
  }
  return initNumberFormat(newNumberRecord(),locales,options);
}
// The native fast path (intl_native_number.silk) for finite Numbers in
// standard notation with Latin digits: the spec holds the rounding options,
// symbols and the text around the number for each sign, built once.
function nfDigitSpec(r){
  // An undefined field is 0; the others are integers.
  return (r.roundingType|0)+'\u0001'+(r.minimumFractionDigits|0)+'\u0001'+(r.maximumFractionDigits|0)+'\u0001'+
    (r.minimumSignificantDigits|0)+'\u0001'+(r.maximumSignificantDigits|0)+'\u0001'+(r.roundingIncrement|0)+'\u0001'+
    (r.roundingMode|0)+'\u0001'+(r.trailingZeroDisplay|0)+'\u0001'+(r.minimumIntegerDigits|0);
}
function nfAffixes(r,loc,sign){
  const both=nfAffixParts(r,loc,sign);
  return partsText(both[0])+'\u0001'+partsText(both[1]);
}
// The parts before and after the number for a sign, as partitionNumber
// makes them.
function nfAffixParts(r,loc,sign){
  const sym=loc.symbols,pats=loc.patterns;
  let pattern;
  if(r.style===1)pattern=sign===1?pats.pctNeg:pats.pctPos;
  else if(r.style===2){
    if(r.currencySign===1)pattern=sign===1?pats.accNeg:pats.accPos;
    else pattern=sign===1?pats.curNeg:pats.curPos;
  }else pattern=sign===1?pats.decNeg:pats.decPos;
  const before=nfList(),after=nfList();
  let list=before;
  if(sign===2)nfAddPart(list,'plusSign',sym.plusSign);
  let at=0;
  while(at<pattern.length){
    if(pattern.slice(at,at+8)==='{number}'){list=after;at+=8}
    else if(pattern.slice(at,at+10)==='{plusSign}'){if(sign===2)nfAddPart(list,'plusSign',sym.plusSign);at+=10}
    else if(pattern.slice(at,at+11)==='{minusSign}'){if(sign===1)nfAddPart(list,'minusSign',sym.minusSign);at+=11}
    else if(pattern.slice(at,at+13)==='{percentSign}'){nfAddPart(list,'percentSign',sym.percentSign);at+=13}
    else if(pattern.slice(at,at+10)==='{currency}'){nfAddPart(list,'currency',currencyText(r,r.dataLocale));at+=10}
    else{
      let end=at+1;
      while(end<pattern.length&&pattern[end]!=='{')end++;
      nfAddPart(list,'literal',pattern.slice(at,end));
      at=end;
    }
  }
  return [before,after];
}
const NF_PART_TYPES={i:'integer',g:'group',d:'decimal',f:'fraction'};
// formatToParts through the fast path: the native op returns the sign
// (0, 1, 2) and the number's parts as type letters and values.
function nfFastParts(r,x){
  const spec=nfFastSpec(r);
  if(spec===null||r.notation!==0)return undefined;
  const text=native('nfParts',x,spec);
  if(text===undefined)return undefined;
  let affixes=r.derived.fastParts;
  if(affixes===undefined){
    const loc=numberLocaleData(r.dataLocale);
    affixes=r.derived.fastParts=[nfAffixParts(r,loc,0),nfAffixParts(r,loc,1),nfAffixParts(r,loc,2)];
  }
  const sides=affixes[text.charCodeAt(0)-48];
  const parts=nfList();
  for(let i=0;i<sides[0].length;i++)nfPut(parts,sides[0][i]);
  let at=1;
  while(at<text.length){
    let end=text.indexOf('\u0001',at+1);
    if(end===-1)end=text.length;
    nfPut(parts,[NF_PART_TYPES[text[at]],text.slice(at+1,end)]);
    at=end+1;
  }
  for(let i=0;i<sides[1].length;i++)nfPut(parts,sides[1][i]);
  return parts;
}
const nfSpecTails=create(null);
let nfSpecTailCount=0;
function nfFastSpec(r){
  let spec=r.derived.fastSpec;
  if(spec===undefined){
    spec=null;
    if((r.notation===0||r.notation===3)&&r.style!==3&&r.numberingSystem==='latn'){
      // The part after the digit options depends on few fields: formatters
      // that differ only in digits share it.
      const grouping=r.useGrouping===false?2:r.useGrouping===0?0:1;
      const key=r.dataLocale+'\u0001'+r.style+'\u0001'+r.currency+'\u0001'+r.currencyDisplay+'\u0001'+
        r.currencySign+'\u0001'+grouping+'\u0001'+r.signDisplay;
      let tail=nfSpecTails[key];
      if(tail===undefined){
        const loc=numberLocaleData(r.dataLocale);
        const last=loc.groupSize[0]||3,next=loc.groupSize[1]||last;
        tail=grouping+'\u0001'+last+'\u0001'+next+'\u0001'+loc.symbols.group+'\u0001'+
          loc.symbols.decimal+'\u0001'+r.signDisplay+'\u0001'+(r.style===1?1:0)+'\u0001'+
          nfAffixes(r,loc,0)+'\u0001'+nfAffixes(r,loc,1)+'\u0001'+nfAffixes(r,loc,2);
        if(nfSpecTailCount++<256)nfSpecTails[key]=tail;
      }
      spec=nfDigitSpec(r)+'\u0001'+tail;
      if(r.notation===3){
        // Field 22: the compact patterns of this display, "exponent U+0003
        // pattern" separated by U+0002.
        const list=numberLocaleData(r.dataLocale).compact;
        let rows='';
        for(let i=0;i<list.length;i++){
          const p=r.compactDisplay===1?list[i][2]:list[i][1];
          if(p){
            if(p.indexOf('{0}')===-1){spec=null;break}
            rows+=(rows===''?'':'\u0002')+list[i][0]+'\u0003'+p;
          }
        }
        if(spec!==null)spec+='\u0001'+(rows===''?'\u0002':rows);
      }
    }
    r.derived.fastSpec=spec;
  }
  return spec;
}
// A unit-style Number through the fast path: the number as the decimal
// style renders it, inside the unit pattern for its plural form.
function nfUnitFast(r,x){
  if(r.notation!==0||r.numberingSystem!=='latn')return undefined;
  let twin=r.derived.decimal;
  if(twin===undefined){
    twin=create(r);
    twin.style=0;
    twin.derived={fastSpec:undefined,fastParts:undefined,fastPartsSpec:undefined};
    r.derived.decimal=twin;
  }
  const spec=nfFastSpec(twin);
  if(spec===null)return undefined;
  const inner=native('nfFormat',x,spec);
  if(inner===undefined)return undefined;
  // One when the value rounds to 1 (unitParts: m === '1'): then its text is
  // the text of 1 or -1.
  let ones=twin.derived.ones;
  if(ones===undefined)ones=twin.derived.ones=[native('nfFormat',1,spec),native('nfFormat',-1,spec)];
  const one=inner===ones[0]||inner===ones[1];
  const pattern=unitPattern(r.dataLocale,r.unit,r.unitDisplay,one);
  if(pattern===undefined)return inner+' '+r.unit;
  const at=pattern.indexOf('{number}');
  return pattern.slice(0,at)+inner+pattern.slice(at+8);
}
function numberFormatFormat(r,x){
  if(typeof x==='number'&&r.style===3){
    const text=nfUnitFast(r,x);
    if(text!==undefined)return text;
  }else if(typeof x==='number'){
    const spec=nfFastSpec(r);
    if(spec!==null){
      const text=native('nfFormat',x,spec);
      if(text!==undefined)return text;
    }
  }
  return partsText(partitionNumber(r,toIntlMV(x)));
}
// Parts records "type U+0001 value U+0002" for the native parts array.
function nfEncodeParts(list){
  let s='';
  for(let i=0;i<list.length;i++)s+=list[i][0]+'\u0001'+list[i][1]+'\u0002';
  return s;
}
// The fast spec followed by the affix records of each sign, or null.
function nfPartsSpec(r){
  let spec=r.derived.fastPartsSpec;
  if(spec===undefined){
    const fast=nfFastSpec(r);
    spec=null;
    if(fast!==null&&r.notation===0){
      const loc=numberLocaleData(r.dataLocale);
      spec=fast;
      for(let sign=0;sign<3;sign++){
        const sides=nfAffixParts(r,loc,sign);
        spec+='\u0004'+nfEncodeParts(sides[0])+'\u0003'+nfEncodeParts(sides[1]);
      }
    }
    r.derived.fastPartsSpec=spec;
  }
  return spec;
}
function numberFormatToParts(r,x){
  if(typeof x==='number'){
    const spec=nfPartsSpec(r);
    if(spec!==null){
      const parts=native('nfPartsArr',x,spec);
      if(parts!==undefined)return parts;
    }
    const parts=nfFastParts(r,x);
    if(parts!==undefined)return partsArray(parts);
  }
  return partsArray(partitionNumber(r,toIntlMV(x)));
}
function numberResolvedOptions(r){
  const o={};
  const add=(k,v)=>{if(v!==undefined)define(o,k,{value:v,writable:true,enumerable:true,configurable:true})};
  add('locale',r.locale);
  add('numberingSystem',r.numberingSystem);
  add('style',NF_STYLES[r.style]);
  if(r.style===2){
    add('currency',r.currency);
    add('currencyDisplay',NF_CURRENCY_DISPLAY[r.currencyDisplay]);
    add('currencySign',NF_CURRENCY_SIGN[r.currencySign]);
  }
  if(r.style===3){add('unit',r.unit);add('unitDisplay',NF_UNIT_DISPLAY[r.unitDisplay])}
  add('minimumIntegerDigits',r.minimumIntegerDigits);
  add('minimumFractionDigits',r.minimumFractionDigits);
  add('maximumFractionDigits',r.maximumFractionDigits);
  add('minimumSignificantDigits',r.minimumSignificantDigits);
  add('maximumSignificantDigits',r.maximumSignificantDigits);
  add('useGrouping',r.useGrouping===false?false:NF_GROUPING[r.useGrouping]);
  add('notation',NF_NOTATION[r.notation]);
  if(r.notation===3)add('compactDisplay',NF_COMPACT[r.compactDisplay]);
  add('signDisplay',NF_SIGN[r.signDisplay]);
  add('roundingIncrement',r.roundingIncrement);
  add('roundingMode',NF_ROUNDING_MODE[r.roundingMode]);
  add('roundingPriority',NF_ROUNDING_PRIORITY[r.roundingPriority]);
  add('trailingZeroDisplay',NF_TRAILING[r.trailingZeroDisplay]);
  return o;
}
methods(NumberFormatProto,{
  get format(){
    const r=thisNumberFormat(this);
    if(r.boundFormat===undefined)r.boundFormat=anonymous((x)=>numberFormatFormat(r,x),1);
    return r.boundFormat;
  },
  formatToParts(value){return numberFormatToParts(thisNumberFormat(this),value)},
  formatRange(start,end){return formatRangeString(thisNumberFormat(this),start,end)},
  formatRangeToParts(start,end){return formatRangeParts(thisNumberFormat(this),start,end)},
  resolvedOptions(){return numberResolvedOptions(thisNumberFormat(this))},
});
constructor(NumberFormat,'NumberFormat',0,NumberFormatProto);
methods(NumberFormat,{
  supportedLocalesOf(locales){return supportedLocalesOf(locales,arguments.length>1?arguments[1]:undefined)},
});

// Number.prototype.toLocaleString and BigInt.prototype.toLocaleString.
methods(Num.prototype,{
  toLocaleString(){
    const x=apply(numberValueOf,this,[]);
    return numberFormatFormat(numberFormatCreate(arguments[0],arguments[1]),x);
  },
});
methods(Big.prototype,{
  toLocaleString(){
    const x=thisBigIntValue(this);
    const r=numberFormatCreate(arguments[0],arguments[1]);
    return partsText(partitionNumber(r,mvFromBigInt(x)));
  },
});

// ---------------------------------------------------------------------------
// Intl.PluralRules.

// The rule set ids of locale: [cardinal, ordinal, ranges], each from the
// nearest locale with that kind of table.
function pluralIds(locale){
  const ids=[undefined,undefined,undefined];
  for(let kind=0;kind<3;kind++){
    let tag=lower(nfCldrTruncate(locale));
    while(tag!==''){
      const v=data('plural',tag);
      if(v!==null&&v[kind]!==null){ids[kind]=v[kind];break}
      tag=nfCldrParent(tag);
    }
  }
  return ids;
}
function pluralCategoryMask(id){
  let mask=32;
  if(id===undefined)return mask;
  const rules=data('plural','#'+id);
  for(let i=0;i<rules.length;i++)mask|=1<<rules[i][0];
  return mask;
}
function newPluralRecord(){
  return {locale:'en-US',type:0,notation:0,compactDisplay:0,minimumIntegerDigits:1,minimumFractionDigits:undefined,
    maximumFractionDigits:undefined,minimumSignificantDigits:undefined,maximumSignificantDigits:undefined,
    roundingType:ROUND_FRACTION,roundingPriority:0,roundingIncrement:1,roundingMode:6,trailingZeroDisplay:0,ids:undefined,digitSpec:undefined};
}
function initPluralRules(r,locales,options){
  const requested=typeof locales==='string'?canonicalizeOne(locales):localeList(locales)[0];
  options=toOptions(options);
  stringOption(options,'localeMatcher',['lookup','best fit'],1);
  r.type=stringOption(options,'type',PLURAL_TYPES,0);
  r.notation=stringOption(options,'notation',NF_NOTATION,0);
  r.compactDisplay=stringOption(options,'compactDisplay',NF_COMPACT,0);
  nfDigitOptions(r,options,0,3,r.notation);
  r.locale=requested===undefined?'en-US':stripExtensions(requested);
  r.ids=pluralIds(r.locale);
  return r;
}
function pluralRulesCreate(locales,options){return initPluralRules(newPluralRecord(),locales,options)}
// The category index of n.
function pluralIndex(r,n){
  if(n!==n||n===1/0||n===-1/0)return 5;
  const id=r.ids[r.type];
  if(id===undefined)return 5;
  if(r.notation!==3){
    let spec=r.digitSpec;
    if(spec===undefined)spec=r.digitSpec=nfDigitSpec(r)+'\u0001#'+id;
    const k=native('nfPlural',abs(n),spec);
    if(k!==undefined)return k;
  }
  const mv=mvFromNumber(abs(n));
  let c=0,e=mv.e;
  if(r.notation===3&&mv.c!==BIG0){
    const magnitude=mvMagnitude(mv.c,mv.e);
    if(magnitude>=3)c=min(floor(magnitude/3)*3,12);
    e-=c;
  }
  const res=formatDigits(r,mv.c,e,false);
  return pluralChoose(id,res.m,c);
}
// The category of the rounded text m with compact exponent c, by the CLDR
// rules of rule set id (intl_native_plural.silk).
function pluralChoose(id,m,c){
  if(id===undefined)return 5;
  return native('plural','#'+id,m,c);
}
function pluralRulesSelect(r,n){return PLURAL_CATEGORIES[pluralIndex(r,toNum(n))]}

const PluralSlots=slots();
function PluralRules(locales,options){
  if(new.target===undefined)throw new TypeErr('Intl.PluralRules must be called with new');
  const object=create(protoFrom(new.target,PluralRulesProto));
  PluralSlots.set(object,initPluralRules(newPluralRecord(),locales,options));
  return object;
}
const PluralRulesProto={};
function thisPluralRules(pr){
  const r=PluralSlots.get(pr);
  if(r===undefined)throw new TypeErr('PluralRules object expected');
  return r;
}
methods(PluralRulesProto,{
  select(value){
    const r=thisPluralRules(this);
    // A finite Number once the spec exists: the native op directly.
    const spec=r.digitSpec;
    if(spec!==undefined&&typeof value==='number'&&value-value===0){
      const k=native('nfPlural',value<0?-value:value,spec);
      if(k!==undefined)return PLURAL_CATEGORIES[k];
    }
    return PLURAL_CATEGORIES[pluralIndex(r,toNum(value))];
  },
  selectRange(start,end){
    const r=thisPluralRules(this);
    if(start===undefined||end===undefined)throw new TypeErr('start and end must be defined');
    const x=toNum(start),y=toNum(end);
    if(x!==x||y!==y)throw new RangeErr('cannot select a range with NaN');
    const a=pluralIndex(r,x),b=pluralIndex(r,y);
    const id=r.ids[2];
    if(id!==undefined){
      const table=data('plural','#'+id);
      for(let i=0;i<table.length;i++)if(table[i][0]===a&&table[i][1]===b)return PLURAL_CATEGORIES[table[i][2]];
    }
    return PLURAL_CATEGORIES[b];
  },
  resolvedOptions(){
    const r=thisPluralRules(this);
    const o={};
    const add=(k,v)=>{if(v!==undefined)define(o,k,{value:v,writable:true,enumerable:true,configurable:true})};
    add('locale',r.locale);
    add('type',PLURAL_TYPES[r.type]);
    add('notation',NF_NOTATION[r.notation]);
    if(r.notation===3)add('compactDisplay',NF_COMPACT[r.compactDisplay]);
    add('minimumIntegerDigits',r.minimumIntegerDigits);
    add('minimumFractionDigits',r.minimumFractionDigits);
    add('maximumFractionDigits',r.maximumFractionDigits);
    add('minimumSignificantDigits',r.minimumSignificantDigits);
    add('maximumSignificantDigits',r.maximumSignificantDigits);
    const mask=pluralCategoryMask(r.ids[r.type]),cats=[];
    for(let i=0;i<6;i++)if(mask&(1<<i))nfPutArray(cats,PLURAL_CATEGORIES[i]);
    add('pluralCategories',cats);
    add('roundingIncrement',r.roundingIncrement);
    add('roundingMode',NF_ROUNDING_MODE[r.roundingMode]);
    add('roundingPriority',NF_ROUNDING_PRIORITY[r.roundingPriority]);
    add('trailingZeroDisplay',NF_TRAILING[r.trailingZeroDisplay]);
    return o;
  },
});
constructor(PluralRules,'PluralRules',0,PluralRulesProto);
methods(PluralRules,{
  supportedLocalesOf(locales){return supportedLocalesOf(locales,arguments.length>1?arguments[1]:undefined)},
});
