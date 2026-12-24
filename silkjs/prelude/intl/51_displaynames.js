// Intl.DisplayNames (js_intl_displaynames.silk, QuickJS intl/displaynames.c)
// over the display name pools of QuickJS intl/locale-data.c (table `display`).
const DN_STYLES=['narrow','short','long'];
const DN_TYPES=['language','region','script','currency','calendar','dateTimeField'];
const DN_FALLBACKS=['code','none'];
const DN_DISPLAYS=['dialect','standard'];
const DN_FIELDS=['era','year','quarter','month','weekOfYear','weekday','day','dayPeriod','hour','minute','second','timeZoneName'];
const DN_POOLS=['languages','regions','scripts','currencies','calendars','dateTimeFields'];
const dnSlots=slots();
let dnRows;

function dnOf(o){
  const r=dnSlots.get(o);
  if(r===undefined)throw new TypeErr('incompatible Intl receiver');
  return r;
}
function dnAlpha(c){return (c>=65&&c<=90)||(c>=97&&c<=122)}
// js_intl_number_options_tables.validNumberingSystem: 3-8 alphanumerics per subtag.
function dnTypeIdentifier(code){
  if(code.length===0)return false;
  let i=0;
  while(i<code.length){
    const start=i;
    while(i<code.length&&code[i]!=='-'){
      const c=code.charCodeAt(i);
      if(!dnAlpha(c)&&!(c>=48&&c<=57))return false;
      i++;
    }
    if(i-start<3||i-start>8)return false;
    if(i<code.length){i++;if(i===code.length)return false}
  }
  return true;
}
function dnValid(code,kind){
  if(kind===0){
    if(!isWellFormed(code))return false;
    let segment=0,size=0;
    for(let i=0;i<code.length;i++){
      if(code[i]==='-'){if(segment>0&&size===1)return false;segment++;size=0}
      else size++;
    }
    return !(segment>0&&size===1);
  }
  if(kind===1){
    if(code.length!==2&&code.length!==3)return false;
    for(let i=0;i<code.length;i++){
      const c=code.charCodeAt(i);
      if(code.length===2?!dnAlpha(c):(c<48||c>57))return false;
    }
    return true;
  }
  if(kind===3){
    if(code.length!==3)return false;
    for(let i=0;i<3;i++){const c=code.charCodeAt(i);if(c<65||c>90)return false}
    return true;
  }
  if(kind===4)return dnTypeIdentifier(code);
  if(kind===5)return contains(DN_FIELDS,code);
  // The reference deliberately does not validate script codes.
  return true;
}
function dnPool(row,name){
  const pool=data('display',row+'/'+name);
  return pool===null?{}:pool;
}
function dnFind(pool,key){
  return getOwn(pool,key)===undefined?undefined:pool[key];
}
function dnLookup(r,code){
  if(dnRows===undefined){
    dnRows=[];
    const keys=tableKeys('display');
    for(let i=0;i<keys.length;i++){
      const row=keys[i].slice(0,keys[i].indexOf('/'));
      if(!contains(dnRows,row))push(dnRows,row);
    }
  }
  for(let i=0;i<dnRows.length;i++){
    const row=dnRows[i];
    if(r.locale.slice(0,row.length)!==row)continue;
    if(r.kind===1&&r.style!==2){
      const name=dnFind(dnPool(row,'regionsShort'),code);
      if(name!==undefined)return name;
    }
    let key=code;
    if(r.kind===4){if(code==='gregory')key='gregorian';if(code==='ethioaa')key='ethiopic-amete-alem'}
    const name=dnFind(dnPool(row,DN_POOLS[r.kind]),key);
    if(name!==undefined)return name;
    if(r.kind===0){
      if(code==='zh-Hans-CN')return 'Chinese (Simplified, China)';
      if(code==='zh-Hant-TW')return 'Chinese (Traditional, Taiwan)';
    }
    return undefined;
  }
  return undefined;
}

function DisplayNames(locales,options){
  if(new.target===undefined)throw new TypeErr('Intl.DisplayNames must be called with new');
  const object=create(protoFrom(new.target,DisplayNamesPrototype));
  const record={locale:extractLocale(locales),style:2,kind:-1,fallback:0,display:0};
  const o=getOptionsObject(options);
  stringOption(o,'localeMatcher',['lookup','best fit'],1);
  record.style=stringOption(o,'style',DN_STYLES,2);
  const type=o.type;
  if(type===undefined)throw new TypeErr('type option is required');
  record.kind=indexOf(DN_TYPES,toTag(type));
  if(record.kind<0)throw new RangeErr('invalid type option');
  record.fallback=stringOption(o,'fallback',DN_FALLBACKS,0);
  record.display=stringOption(o,'languageDisplay',DN_DISPLAYS,0);
  dnSlots.set(object,record);
  return object;
}
const DisplayNamesPrototype={};
methods(DisplayNamesPrototype,{
  of(code){
    const r=dnOf(this);
    let text=toStr(code);
    const nul=text.indexOf('\0');
    if(nul!==-1)text=text.slice(0,nul);
    if(!dnValid(text,r.kind))throw new RangeErr('invalid display name code');
    const name=dnLookup(r,text);
    if(name!==undefined)return name;
    return r.fallback===1?undefined:text;
  },
  resolvedOptions(){
    const r=dnOf(this);
    const out={};
    const put=(name,value)=>define(out,name,{value,writable:true,enumerable:true,configurable:true});
    put('locale',r.locale);
    put('style',DN_STYLES[r.style]);
    put('type',DN_TYPES[r.kind]);
    put('fallback',DN_FALLBACKS[r.fallback]);
    if(r.kind===0)put('languageDisplay',DN_DISPLAYS[r.display]);
    return out;
  },
});
constructor(DisplayNames,'DisplayNames',2,DisplayNamesPrototype);
method(DisplayNames,'supportedLocalesOf',{supportedLocalesOf(locales,options){return supportedLocalesOf(locales,options)}}.supportedLocalesOf,1);
