// Intl.DurationFormat (js_intl_durationformat.silk, js_intl_duration_render.silk,
// js_intl_duration_math.silk; QuickJS intl/durationformat.c). Each unit is
// formatted by a NumberFormat record and the groups are joined with the CLDR
// unit list patterns of the locale (table durationList).
const DU_STYLES=['long','short','narrow','digital','numeric','2-digit','fractional'];
const DU_UNITS=['years','months','weeks','days','hours','minutes','seconds','milliseconds','microseconds','nanoseconds'];
const DU_UNIT_NAMES=['year','month','week','day','hour','minute','second','millisecond','microsecond','nanosecond'];
const DU_DISPLAYS=['yearsDisplay','monthsDisplay','weeksDisplay','daysDisplay','hoursDisplay','minutesDisplay',
  'secondsDisplay','millisecondsDisplay','microsecondsDisplay','nanosecondsDisplay'];
const DU_DISPLAY_NAMES=['auto','always'];
const DU_LIMITS=[4294967296,4294967296,4294967296,104249991375,2501999792984,150119987579017,
  9007199254740992,9007199254740992000,9007199254740992000000,9007199254740992000000000];
const duSlots=slots();

// The raw nu keyword of a canonical tag (shared.locale_unicode_key_view).
function duNuKey(locale){
  const u=findUExtension(locale);
  if(u===-1)return undefined;
  const parts=split(locale.slice(u+3),'-');
  for(let i=0;i<parts.length;i++){
    if(parts[i]!=='nu')continue;
    const values=[];
    for(let j=i+1;j<parts.length&&parts[j].length>2;j++)push(values,parts[j]);
    return values.length===0?undefined:join(values,'-');
  }
  return undefined;
}
function duKnownNumbering(name){return contains(NUMBERING_SYSTEMS,name)}

// A Temporal.Duration's ten fields, or undefined for other objects. The
// Temporal prelude replaces this once Temporal.Duration exists.
let duTemporalFields=function(o){return undefined};

// InitializeDurationFormat in the reference's order of option reads.
function duCreate(locales,options){
  const r={locale:extractLocale(locales),numbering:'latn',style:1,unitStyle:[],unitDisplay:[],
    fractionalDigits:undefined,numberCache:create(null)};
  const canonical=firstLocale(locales);
  let explicit=false;
  let fromTag=canonical===undefined?undefined:duNuKey(canonical);
  if(fromTag!==undefined&&!duKnownNumbering(fromTag))fromTag=undefined;
  if(fromTag!==undefined)r.numbering=fromTag;
  const o=getOptionsObject(options);
  stringOption(o,'localeMatcher',['lookup','best fit'],1);
  const ns=o.numberingSystem;
  if(ns!==undefined){
    const text=toStr(ns);
    let valid=text.length>=3&&text.length<=8;
    for(let j=0;j<text.length&&valid;j++){
      const c=text.charCodeAt(j);
      if(!((c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)))valid=false;
    }
    if(!valid)throw new RangeErr('invalid numberingSystem');
    if(duKnownNumbering(text)){r.numbering=text;explicit=true}
  }
  r.style=stringOption(o,'style',['long','short','narrow','digital'],1);
  let previous=-1;
  for(let i=0;i<10;i++){
    let style;
    if(i<4)style=stringOption(o,DU_UNITS[i],['long','short','narrow'],-1);
    else if(i<7){style=stringOption(o,DU_UNITS[i],['long','short','narrow','numeric','2-digit'],-1);if(style>=3)style++}
    else{style=stringOption(o,DU_UNITS[i],['long','short','narrow','numeric'],-1);if(style===3)style=4}
    let defaultDisplay=1;
    if(style<0){
      if(r.style===3){style=4;if(i<4)style=1;if(i<4||i>=7)defaultDisplay=0}
      else if(previous>=4){style=4;if(i!==5&&i!==6)defaultDisplay=0}
      else{style=r.style;defaultDisplay=0}
    }
    if(style===4&&i>=7){style=6;defaultDisplay=0}
    const display=stringOption(o,DU_DISPLAYS[i],DU_DISPLAY_NAMES,defaultDisplay);
    if((display===1&&style===6)||(previous===6&&style!==6)||((previous===4||previous===5)&&style<4))
      throw new RangeErr('invalid duration unit style');
    if((i===5||i===6)&&(previous===4||previous===5))style=5;
    r.unitStyle[i]=style;r.unitDisplay[i]=display;previous=style;
  }
  r.fractionalDigits=numberOption(o,'fractionalDigits',0,9);
  if(fromTag!==undefined&&(!explicit||fromTag===r.numbering))r.locale+='-u-nu-'+fromTag;
  return r;
}

// ToTemporalDuration for DurationFormat: the ten field values as numbers.
function duIntegral(v,wide){
  const n=toNum(v);
  if(!isFinite_(n)||floor(n)!==n)throw new RangeErr('value must be an integer');
  const limit=wide?170141183460469231731687303715884105728:9223372036854775808;
  if(n>=limit||n< -limit)throw new RangeErr('value out of range');
  return n===0?0:n;
}
const DU_FIELD_ORDER=['days','hours','microseconds','milliseconds','minutes','months','nanoseconds','seconds','weeks','years'];
const DU_FIELD_INDEX=[3,4,8,7,5,1,9,6,2,0];
function duMixed(v){
  let sign=0;
  for(let i=0;i<10;i++){
    if(v[i]===0)continue;
    const s=v[i]<0?-1:1;
    if(sign!==0&&sign!==s)return true;
    sign=s;
  }
  return false;
}
function duToFields(item){
  if(isObject(item)){
    const fields=duTemporalFields(item);
    if(fields!==undefined)return fields;
    const v=[0,0,0,0,0,0,0,0,0,0];
    let any=false;
    for(let i=0;i<10;i++){
      const x=item[DU_FIELD_ORDER[i]];
      if(x===undefined)continue;
      any=true;
      const k=DU_FIELD_INDEX[i];
      v[k]=duIntegral(x,k>=8);
    }
    if(!any)throw new TypeErr('no duration properties found');
    if(duMixed(v))throw new RangeErr('mixed-sign duration not allowed');
    return v;
  }
  if(typeof item==='string'){
    const v=duParse(item);
    if(v===undefined)throw new RangeErr('invalid duration string');
    return v;
  }
  throw new TypeErr('cannot convert argument to Temporal.Duration');
}
// js_temporal_duration_parse.silk: an ISO 8601 duration, or undefined.
function duParse(s){
  const L=9223372036854775808;
  const isDigit_=c=>c>='0'&&c<='9';
  let p=0;
  const negative=s[p]==='-';
  if(negative||s[p]==='+')p++;
  if(s[p]!=='P'&&s[p]!=='p')return undefined;
  p++;
  let hasT=false,hasValue=false,hasMinutes=false,hasSeconds=false,fracHours=false,fracMinutes=false;
  let years=0,months=0,weeks=0,days=0,hours=0,minutes=0,seconds=0,ms=0,us=0,ns=0;
  while(p<s.length){
    const ch=s[p];
    if(ch==='\0')break;
    if(ch==='T'||ch==='t'){if(hasT)return undefined;hasT=true;p++;continue}
    if(!isDigit_(ch))return undefined;
    let buf='',dots=0,dot=0;
    while(p<s.length&&(isDigit_(s[p])||s[p]==='.'||s[p]===',')){
      if(buf.length>=63)return undefined;
      let c=s[p];
      if(c===',')c='.';
      if(c==='.'){dots++;dot=buf.length}
      buf+=c;p++;
    }
    if(buf.length>=63||dots>1||buf[buf.length-1]==='.')return undefined;
    const num=+buf;
    if(!isFinite_(num))return undefined;
    if(p>=s.length||s[p]==='\0')return undefined;
    const c=lower(s[p]);
    hasValue=true;
    if(hasT){
      if(c==='h'){if(floor(num)!==num)fracHours=true;hours+=num}
      else if(c==='m'){hasMinutes=true;if(floor(num)!==num)fracMinutes=true;minutes+=num}
      else if(c==='s'){
        hasSeconds=true;
        let count=buf.length,fractionDigits=0;
        if(dots!==0){count=dot;fractionDigits=buf.length-dot-1;if(fractionDigits>9)return undefined;if(count>=32)count=31}
        let whole=0;
        for(let k=0;k<count;k++){
          if(whole>900719925474099)return undefined;
          whole=whole*10+(buf.charCodeAt(k)-48);
        }
        if(whole>9007199254740991)return undefined;
        seconds+=whole;
        if(dots!==0){
          let frac=0;
          for(let digits=0;digits<9;digits++){
            const d=digits<fractionDigits?buf[count+1+digits]:'0';
            if(!isDigit_(d))break;
            frac=frac*10+(d.charCodeAt(0)-48);
          }
          ms+=trunc(frac/1000000);us+=trunc(frac/1000)%1000;ns+=frac%1000;
        }
      }else return undefined;
    }else{
      if(floor(num)!==num)return undefined;
      if(num>=L)return undefined;
      if(c==='y')years=num;else if(c==='m')months=num;else if(c==='w')weeks=num;else if(c==='d')days=num;
      else return undefined;
    }
    p++;
  }
  if(!hasValue||(fracHours&&(hasMinutes||hasSeconds))||(fracMinutes&&hasSeconds))return undefined;
  if(hours>=L||minutes>=L||seconds>=L)return undefined;
  const H=floor(hours);minutes+=(hours-H)*60;
  if(minutes>=L)return undefined;
  const M=floor(minutes);seconds+=(minutes-M)*60;
  if(seconds>=L)return undefined;
  let S=floor(seconds);ms+=(seconds-S)*1000;
  let MS=floor(ms);us+=(ms-MS)*1000;
  let micros=floor(us);ns+=(us-micros)*1000;
  let nanos=floor(ns+0.5);
  if(nanos>=1000){micros+=trunc(nanos/1000);nanos%=1000}else if(nanos<0){micros--;nanos+=1000}
  if(micros>=1000){MS+=trunc(micros/1000);micros%=1000}else if(micros<0){MS--;micros+=1000}
  if(MS>=1000){S+=trunc(MS/1000);MS%=1000}else if(MS<0){S--;MS+=1000}
  const v=[years,months,weeks,days,H,M,S,MS,micros,nanos];
  if(negative)for(let i=0;i<10;i++)v[i]=v[i]===0?0:-v[i];
  return v;
}

// IsValidDuration over binary64 values (js_intl_duration_math.silk).
const DU_B0=Big(0),DU_B1E3=Big(1000),DU_B1E6=Big(1000000),DU_B1E9=Big(1000000000);
function duBig(x){return Big(abs(x))}
function duValid(v){
  let negative=false,positive=false;
  for(let i=0;i<10;i++){
    if(v[i]<0)negative=true;
    if(v[i]>0)positive=true;
    if(abs(v[i])>=DU_LIMITS[i])return false;
  }
  if(negative&&positive)return false;
  // Below 1e9 per unit from days down, the total stays far below 2**53
  // seconds: skip the exact sum.
  let small=true;
  for(let i=3;i<10;i++)if(abs(v[i])>=1e9){small=false;break}
  if(small)return true;
  const total=(duBig(v[3])*Big(86400)+duBig(v[4])*Big(3600)+duBig(v[5])*Big(60)+duBig(v[6]))*DU_B1E9+
    duBig(v[7])*DU_B1E6+duBig(v[8])*DU_B1E3+duBig(v[9]);
  return total/DU_B1E9<Big(9007199254740992);
}
// The decimal text of the unit before the fractional ones: exponent 9 for
// seconds, 6 for milliseconds, 3 for microseconds.
function duFractional(v,exponent){
  let negative=false;
  for(let i=3;i<10;i++)if(v[i]!==0){negative=v[i]<0;break}
  let total=duBig(v[9]);
  if(exponent>=3)total+=duBig(v[8])*DU_B1E3;
  if(exponent>=6)total+=duBig(v[7])*DU_B1E6;
  if(exponent>=9)total+=duBig(v[6])*DU_B1E9;
  const unit=exponent===9?DU_B1E9:exponent===6?DU_B1E6:DU_B1E3;
  const whole=total/unit;
  let frac=''+(total%unit);
  while(frac.length<exponent)frac='0'+frac;
  return (negative&&whole!==DU_B0?'-':'')+whole+'.'+frac;
}

// The NumberFormat record for unit i, cached on the DurationFormat record.
function duNumberFormat(r,i,signNever,exponent){
  const key=i+(signNever?'n':'s');
  let nf=r.numberCache[key];
  if(nf!==undefined)return nf;
  const style=r.unitStyle[i];
  const o=create(null);
  o.numberingSystem=r.numbering;
  if(signNever)o.signDisplay='never';
  if(exponent!==0){
    const lo=r.fractionalDigits===undefined?0:r.fractionalDigits;
    const hi=r.fractionalDigits===undefined?9:r.fractionalDigits;
    o.maximumFractionDigits=hi;o.minimumFractionDigits=lo;o.roundingMode='trunc';
  }
  if(style===5)o.minimumIntegerDigits=2;
  if(style<4){o.style='unit';o.unit=DU_UNIT_NAMES[i];o.unitDisplay=DU_STYLES[style]}
  else o.useGrouping=false;
  nf=numberFormatCreate(r.locale,o);
  r.numberCache[key]=nf;
  return nf;
}
function duDefinePart(o,name,value){define(o,name,{value,writable:true,enumerable:true,configurable:true})}
function duLiteral(value){const o={};duDefinePart(o,'type','literal');duDefinePart(o,'value',value);return o}

// The groups of a duration: each group's text and parts. A group is one unit,
// or a run of numeric units joined by ':'.
function duGroups(r,v,wantParts){
  const strings=[],lists=[];
  let current=[],text='';
  let negative=false;
  for(let i=0;i<10;i++)if(v[i]<0)negative=true;
  let firstSign=true,separator=false;
  const flush=()=>{if(text==='')return;push(strings,text);push(lists,current);current=[];text=''};
  for(let i=0;i<10;i++){
    const style=r.unitStyle[i],display=r.unitDisplay[i];
    let exponent=0;
    if(i===6&&r.unitStyle[7]===6)exponent=9;
    else if(i===7&&r.unitStyle[8]===6)exponent=6;
    else if(i===8&&r.unitStyle[9]===6)exponent=3;
    let required=false;
    if(i===5&&separator)required=r.unitDisplay[6]===1||v[6]!==0||v[7]!==0||v[8]!==0||v[9]!==0;
    let show=v[i]!==0||display===1||required;
    if(exponent!==0)for(let j=i+1;j<10;j++)if(v[j]!==0)show=true;
    if(style<0||display<0||!show)continue;
    if(!separator)flush();
    else{text+=':';push(current,duLiteral(':'))}
    let number=v[i],signNever=false;
    if(firstSign){firstSign=false;if(number===0&&negative)number=-0}
    else signNever=true;
    const argument=exponent!==0?duFractional(v,exponent):number;
    const nf=duNumberFormat(r,i,signNever,exponent);
    if(!wantParts){
      // format() needs the text alone, which the parts would concatenate to.
      text+=numberFormatFormat(nf,argument);
      if(!separator&&(style===4||style===5))separator=true;
      if(exponent!==0)break;
      continue;
    }
    const parts=numberFormatToParts(nf,argument);
    for(let j=0;j<parts.length;j++){
      duDefinePart(parts[j],'unit',DU_UNIT_NAMES[i]);
      text+=parts[j].value;
      push(current,parts[j]);
    }
    if(!separator&&(style===4||style===5))separator=true;
    if(exponent!==0)break;
  }
  flush();
  return {strings,lists};
}

// The unit list patterns of locale and style: [start, middle, end, pair],
// each [between, after].
const duListCache=create(null);
function duListPatterns(locale,style){
  let sets=duListCache[locale];
  if(sets===undefined){
    const found=nfCldrFind('durationList',locale);
    sets=duListCache[locale]=found!==undefined?found.value:data('durationList','und');
  }
  return sets[style];
}
function duSeparator(p,index,count){
  if(count===2)return p[3][0];
  if(index===1)return p[0][0];
  if(index===count-1)return p[2][0];
  return p[1][0];
}
function duTrailer(p,count){
  if(count<2)return '';
  if(count===2)return p[3][1];
  let out=p[2][1];
  for(let i=3;i<count;i++)out+=p[1][1];
  return out+p[0][1];
}
function duFormat(r,input,parts){
  if(input===undefined||input===null||typeof input==='boolean'||typeof input==='symbol'||
    typeof input==='number'||typeof input==='bigint')throw new TypeErr('format requires a duration argument');
  const v=duToFields(input);
  if(!duValid(v))throw new RangeErr('duration out of range');
  const g=duGroups(r,v,parts);
  const p=duListPatterns(r.locale,r.style===3?1:r.style);
  const count=g.strings.length;
  if(!parts){
    let out='';
    for(let i=0;i<count;i++){if(i>0)out+=duSeparator(p,i,count);out+=g.strings[i]}
    return out+duTrailer(p,count);
  }
  const out=[];
  for(let i=0;i<count;i++){
    if(i>0)push(out,duLiteral(duSeparator(p,i,count)));
    const group=g.lists[i];
    for(let j=0;j<group.length;j++)push(out,group[j]);
  }
  const after=duTrailer(p,count);
  if(after!=='')push(out,duLiteral(after));
  return out;
}
function duResolved(r){
  const o={};
  const add=(k,v)=>define(o,k,{value:v,writable:true,enumerable:true,configurable:true});
  add('locale',r.locale);
  add('numberingSystem',r.numbering);
  add('style',DU_STYLES[r.style]);
  for(let i=0;i<10;i++){
    let style=r.unitStyle[i];
    if(style===6)style=4;
    if(style>=0)add(DU_UNITS[i],DU_STYLES[style]);
    if(r.unitDisplay[i]>=0)add(DU_DISPLAYS[i],DU_DISPLAY_NAMES[r.unitDisplay[i]]);
  }
  if(r.fractionalDigits!==undefined)add('fractionalDigits',r.fractionalDigits);
  return o;
}

function DurationFormat(locales,options){
  if(new.target===undefined)throw new TypeErr('Intl.DurationFormat must be called with new');
  const object=create(protoFrom(new.target,DurationFormatProto));
  duSlots.set(object,duCreate(locales,options));
  return object;
}
const DurationFormatProto={};
function duThis(o){
  const r=duSlots.get(o);
  if(r===undefined)throw new TypeErr('DurationFormat object expected');
  return r;
}
methods(DurationFormatProto,{
  format(duration){return duFormat(duThis(this),duration,false)},
  formatToParts(duration){return duFormat(duThis(this),duration,true)},
  resolvedOptions(){return duResolved(duThis(this))},
});
constructor(DurationFormat,'DurationFormat',0,DurationFormatProto);
methods(DurationFormat,{
  supportedLocalesOf(locales){return supportedLocalesOf(locales,arguments.length>1?arguments[1]:undefined)},
});
