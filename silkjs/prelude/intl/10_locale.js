// Intl.Locale, pinned js_intl_locale.silk, js_intl_locale_options.silk,
// js_intl_locale_info.silk and js_intl_locale_info_tags.silk (QuickJS
// intl/locale.c:63-2232). The 16-subtag scratch limits and the reference's
// first-extension-only u scan are kept.
const LocaleSlots=slots();

function localeAlpha(c){c|=32;return c>=97&&c<=122}
function localeDigit(c){return c>=48&&c<=57}
function localeAlnum(c){return localeAlpha(c)||localeDigit(c)}
function allOf(s,test){for(let i=0;i<s.length;i++)if(!test(s.charCodeAt(i)))return false;return true}
function isLanguageSubtag(s){return s.length>=2&&s.length<=8&&s.length!==4&&allOf(s,localeAlpha)}
function isScriptSubtag(s){return s.length===4&&allOf(s,localeAlpha)}
function isRegionSubtag(s){return (s.length===2&&allOf(s,localeAlpha))||(s.length===3&&allOf(s,localeDigit))}
function isVariantSubtag(s){
  if(!((s.length>=5&&s.length<=8)||(s.length===4&&localeDigit(s.charCodeAt(0)))))return false;
  return allOf(s,localeAlnum);
}
function isValidType(s){
  if(s.length===0)return false;
  let i=0;
  while(i<s.length){
    const start=i;
    while(i<s.length&&s[i]!=='-'){if(!localeAlnum(s.charCodeAt(i)))return false;i++}
    if(i-start<3||i-start>8)return false;
    if(i<s.length){i++;if(i===s.length)return false}
  }
  return true;
}
// Byte order, optionally ASCII case folded.
function compareTag(a,b,fold){
  if(fold){a=lower(a);b=lower(b)}
  return a<b?-1:a>b?1:0;
}
function titleCase(s){return upper(s.slice(0,1))+lower(s.slice(1))}
// Splits on '-' into at most 16 parts, like the C scratch buffers.
function splitParts(s){
  const parts=[];
  let i=0;
  while(i<s.length&&parts.length<16){
    const start=i;
    while(i<s.length&&s[i]!=='-')i++;
    push(parts,s.slice(start,i));
    if(i<s.length)i++;
  }
  return parts;
}
function sortRange(parts,start,end){
  for(let i=start;i<end;i++){
    let j=i;
    while(j>start&&compareTag(parts[j-1],parts[j],false)>0){const t=parts[j-1];parts[j-1]=parts[j];parts[j]=t;j--}
  }
}
function joinRange(parts,start,end){
  let out='';
  for(let i=start;i<end;i++){if(i>start)out+='-';out+=parts[i]}
  return lower(out);
}
// The first u extension, when no other singleton comes before it.
function uExtension(s){
  let i=0,start=0,found=false,current='',other=false;
  while(i<s.length){
    let j=i;
    while(j<s.length&&s[j]!=='-')j++;
    if(j-i===1&&localeAlpha(s.charCodeAt(i))){
      if(current==='u'&&found)return {start,end:i-1,found:true};
      current=s[i];
      if(current==='u'&&!other){start=i;found=true}else other=true;
    }
    i=j+1;
  }
  return {start,end:s.length,found:current==='u'&&found};
}
function keywordAlias(key,value){
  if(compareTag(key,'ca',true)===0){
    if(compareTag(value,'islamicc',true)===0)return 'islamic-civil';
    if(compareTag(value,'ethiopic-amete-alem',true)===0)return 'ethioaa';
    if(compareTag(value,'gregorian',true)===0)return 'gregory';
  }
  return value;
}
function canonicalValue(key,value){
  const v=keywordAlias(key,lower(value));
  return v==='true'?'':v;
}
function setKeyword(keywords,key,value){
  for(let i=0;i<keywords.length;i++)if(keywords[i].key===key){keywords[i]={key,value};return}
  if(keywords.length<16)push(keywords,{key,value});
}
// The attributes of a u extension s ("u-..."); its keywords go to keywords.
function parseKeywords(s,keywords){
  let attributes='',i=2;
  while(i<s.length){
    let j=i;
    while(j<s.length&&s[j]!=='-')j++;
    const length=j-i;
    if(length===2&&localeAlnum(s.charCodeAt(i))&&localeAlpha(s.charCodeAt(i+1))){
      const key=s.slice(i,i+2);
      i=j+1;
      const start=i;
      while(i<s.length){
        let k=i;
        while(k<s.length&&s[k]!=='-')k++;
        if(k-i===2&&localeAlpha(s.charCodeAt(i))&&localeAlnum(s.charCodeAt(i+1)))break;
        i=k+1;
      }
      let end=i>s.length?s.length:i;
      if(end>start&&s[end-1]==='-')end--;
      const value=end>start?s.slice(start,end):'';
      let seen=false;
      for(let k=0;k<keywords.length;k++)if(keywords[k].key===key){seen=true;break}
      if(!seen)setKeyword(keywords,key,keywordAlias(key,value));
    }else{
      if(length>=3&&length<=8){if(attributes.length)attributes+='-';attributes+=s.slice(i,j)}
      i=j+1;
    }
  }
  return attributes;
}
// Fills language, script, region and variants from base; returns the index
// of the first singleton subtag, or 0.
function parseBase(record,base,stopAtExtension){
  const parts=splitParts(base.slice(0,255));
  const count=parts.length;
  let end=count,ext=0;
  for(let i=1;i<count;i++){
    if(parts[i].length===1&&localeAlpha(parts[i].charCodeAt(0))){ext=i;if(stopAtExtension)end=i;break}
  }
  record.language=count>0?parts[0]:'';
  record.script=undefined;record.region=undefined;record.variants=undefined;
  let index=1;
  if(index<end&&isScriptSubtag(parts[index])){record.script=titleCase(parts[index]);index++}
  if(index<end&&isRegionSubtag(parts[index])){record.region=upper(parts[index]);index++}
  if(index<end){sortRange(parts,index,end);record.variants=joinRange(parts,index,end)}
  return ext;
}
function optionText(options,name){
  const v=options[name];
  return v===undefined?undefined:toTag(v);
}
function variantsOption(text){
  if(text.length===0)throw new RangeErr('invalid variants');
  const bounded=text.slice(0,255);
  let dashes=0;
  for(let i=0;i<text.length;i++){
    if(text[i]==='-')dashes++;
    if(i<255&&text.charCodeAt(i)>=128)throw new RangeErr('invalid variant subtag');
  }
  const parts=splitParts(bounded),count=parts.length;
  if((count===0&&dashes>0)||(count>0&&dashes!==count-1))throw new RangeErr('invalid variant subtag');
  for(let i=0;i<count;i++)if(!isVariantSubtag(parts[i]))throw new RangeErr('invalid variant subtag');
  for(let i=0;i<count;i++)for(let j=i+1;j<count;j++)
    if(compareTag(parts[i],parts[j],true)===0)throw new RangeErr('duplicate variant subtag');
  sortRange(parts,0,count);
  return joinRange(parts,0,count);
}
const WEEKDAY_NUMBERS={'0':'sun','7':'sun','1':'mon','2':'tue','3':'wed','4':'thu','5':'fri','6':'sat'};
const OPTION_NAMES=['calendar','collation','firstDayOfWeek','hourCycle','caseFirst','numeric','numberingSystem'];
const OPTION_KEYS=['ca','co','fw','hc','kf','kn','nu'];
const RECORD_FIELDS={ca:'calendar',co:'collation',fw:'firstDayOfWeek',hc:'hourCycle',kf:'caseFirst',nu:'numberingSystem'};
// The Locale record of canonical tag with options applied.
function buildLocale(canonical,options){
  const record={locale:'',baseName:'',language:'',script:undefined,region:undefined,variants:undefined,
    calendar:undefined,collation:undefined,hourCycle:undefined,numberingSystem:undefined,caseFirst:undefined,
    firstDayOfWeek:undefined,numeric:-1};
  const extension=uExtension(canonical);
  const base=extension.found?canonical.slice(0,extension.start-1):canonical;
  const keywords=[];
  let attributes='';
  if(extension.found)attributes=parseKeywords(canonical.slice(extension.start,extension.end),keywords);
  const extIndex=parseBase(record,base,true);
  let suffix='';
  if(extIndex>0&&!extension.found){
    let pos=0;
    for(let index=0;pos<canonical.length&&index<extIndex;index++){
      while(pos<canonical.length&&canonical[pos]!=='-')pos++;
      pos++;
    }
    if(pos<=canonical.length)suffix=canonical.slice(pos-1);
  }
  let v=optionText(options,'language');
  if(v!==undefined){if(!isLanguageSubtag(v))throw new RangeErr('invalid language subtag');record.language=v}
  v=optionText(options,'script');
  if(v!==undefined){if(!isScriptSubtag(v))throw new RangeErr('invalid script subtag');record.script=titleCase(v)}
  v=optionText(options,'region');
  if(v!==undefined){if(!isRegionSubtag(v))throw new RangeErr('invalid region subtag');record.region=upper(v)}
  v=optionText(options,'variants');
  if(v!==undefined)record.variants=variantsOption(v);
  record.baseName=record.language;
  if(record.script!==undefined)record.baseName+='-'+record.script;
  if(record.region!==undefined)record.baseName+='-'+record.region;
  if(record.variants!==undefined)record.baseName+='-'+record.variants;
  for(let index=0;index<7;index++){
    const name=OPTION_NAMES[index];
    if(index===5){
      const numeric=options[name];
      if(numeric!==undefined){
        record.numeric=numeric?1:0;
        setKeyword(keywords,'kn',numeric?'true':'false');
      }
      continue;
    }
    const text=optionText(options,name);
    if(text===undefined)continue;
    let selected=text;
    if(index===2){const mapped=getOwn(WEEKDAY_NUMBERS,text);if(mapped!==undefined)selected=mapped.value}
    if(index===3){if(text!=='h11'&&text!=='h12'&&text!=='h23'&&text!=='h24')throw new RangeErr('invalid hourCycle')}
    else if(index===4){if(text!=='upper'&&text!=='lower'&&text!=='false')throw new RangeErr('invalid caseFirst')}
    else if(!isValidType(selected))throw new RangeErr('invalid '+name);
    const normalized=canonicalValue(OPTION_KEYS[index],selected);
    setKeyword(keywords,OPTION_KEYS[index],normalized);
    record[name]=normalized;
  }
  for(let index=0;index<keywords.length;index++){
    const key=keywords[index].key,text=keywords[index].value;
    const field=getOwn(RECORD_FIELDS,key);
    if(key==='kn'){if(record.numeric<0)record.numeric=text==='true'||text===''?1:0}
    else if(field!==undefined&&record[field.value]===undefined)
      record[field.value]=key==='kf'&&text==='true'?'':text;
  }
  if(record.numeric<0)record.numeric=0;
  let result=record.baseName;
  const order=[];
  for(let index=0;index<keywords.length;index++){
    push(order,index);
    let j=index;
    while(j>0&&compareTag(keywords[order[j-1]].key,keywords[order[j]].key,false)>0){
      const t=order[j-1];order[j-1]=order[j];order[j]=t;j--;
    }
  }
  if(attributes.length>0){
    const parts=splitParts(attributes.slice(0,255));
    if(parts.length>1){sortRange(parts,0,parts.length);attributes=joinRange(parts,0,parts.length)}
  }
  if(keywords.length>0||attributes.length>0){
    result+='-u';
    if(attributes.length>0)result+='-'+attributes;
    for(let index=0;index<keywords.length;index++){
      const kw=keywords[order[index]];
      result+='-'+kw.key;
      if(kw.value!==''&&kw.value!=='true')result+='-'+kw.value;
    }
  }
  if(extension.found&&extension.end<canonical.length)result+=canonical.slice(extension.end);
  result+=suffix;
  if(isWellFormed(result)){
    result=canonicalTag(result);
    const newExt=uExtension(result);
    const newBase=newExt.start>0?result.slice(0,newExt.start-1):result;
    record.baseName=newBase;
    parseBase(record,newBase,false);
  }
  record.locale=result;
  return record;
}

// Likely subtags (js_intl_locale_info_tags.silk).
function extensionAt(locale){
  let i=0;
  while(i<locale.length){
    let j=i;
    while(j<locale.length&&locale[j]!=='-')j++;
    if(j-i===1&&localeAlpha(locale.charCodeAt(i))&&i>0)return i-1;
    i=j+1;
  }
  return locale.length;
}
function baseOf(locale){return locale.slice(0,extensionAt(locale)).slice(0,255)}
function parseName(base){
  const name={parts:[],language:'',script:'',region:'',variant:1};
  let at=0;
  while(at<base.length&&name.parts.length<16){
    let end=at;
    while(end<base.length&&base[end]!=='-')end++;
    push(name.parts,base.slice(at,end));
    at=end+1;
  }
  const parts=name.parts;
  if(parts.length===0)return name;
  name.language=parts[0];
  if(parts.length>1&&isScriptSubtag(parts[1])){name.script=parts[1];name.variant=2}
  if(parts.length>name.variant&&isRegionSubtag(parts[name.variant])){name.region=parts[name.variant];name.variant++}
  return name;
}
function likely(key){
  const v=data('likely',key);
  return v===null?'':v;
}
function joinName(name,language,script,region){
  let out=language;
  if(script!=='')out+='-'+script;
  if(region!=='')out+='-'+region;
  for(let i=name.variant;i<name.parts.length;i++)if(name.parts[i]!=='')out+='-'+name.parts[i];
  return out.slice(0,255);
}
// AddLikelySubtags of name with the given subtags, or undefined.
function maximizeName(name,language,script,region){
  const hasLanguage=language!==''&&language!=='und',hasScript=script!==''&&script!=='Zzzz',hasRegion=region!==''&&region!=='ZZ';
  if(!(hasLanguage&&hasScript&&hasRegion)){
    const prefix=hasLanguage?language:'und';
    let found='';
    if(!hasLanguage&&hasScript&&hasRegion)found=likely('und-'+script+'-'+region);
    if(found===''&&hasScript)found=likely(prefix+'-'+script);
    if(found===''&&hasRegion)found=likely(prefix+'-'+region);
    if(found==='')found=likely(prefix);
    if(found==='')return undefined;
    const value=parseName(found);
    if(value.parts.length!==3)return undefined;
    if(!hasLanguage)language=value.language;
    if(!hasScript)script=value.script;
    if(!hasRegion)region=value.region;
  }
  return joinName(name,language,script,region);
}
// Pure in its arguments; maximize and minimize repeat the same tags.
let transformCache=create(null),transformCount=0;
function transformLocale(locale,minimize){
  const key=(minimize?'-':'+')+locale;
  let v=transformCache[key];
  if(v===undefined){
    v=transformLocaleOnce(locale,minimize);
    if(++transformCount>512){transformCache=create(null);transformCount=1}
    transformCache[key]=v;
  }
  return v;
}
function transformLocaleOnce(locale,minimize){
  const offset=extensionAt(locale);
  const original=baseOf(locale);
  const name=parseName(original);
  const maximal=name.parts.length===0?undefined:maximizeName(name,name.language,name.script,name.region);
  let selected;
  if(maximal===undefined)selected=original;
  else if(!minimize)selected=maximal;
  else{
    const full=parseName(maximal);
    if(maximizeName(full,full.language,'','')===maximal)selected=joinName(full,full.language,'','');
    else if(full.region!==''&&maximizeName(full,full.language,'',full.region)===maximal)selected=joinName(full,full.language,'',full.region);
    else if(full.script!==''&&maximizeName(full,full.language,full.script,'')===maximal)selected=joinName(full,full.language,full.script,'');
    else selected=maximal;
  }
  return selected+locale.slice(offset);
}

// Locale info (js_intl_locale_info.silk).
function keywordValue(locale,key){
  const u=locale.indexOf('-u-'),x=locale.indexOf('-x-');
  if(u===-1||(x!==-1&&u>x))return undefined;
  let at=u+3;
  while(at<locale.length){
    let end=at;
    while(end<locale.length&&locale[end]!=='-')end++;
    if(end-at===2&&locale.slice(at,end)===key){
      let start=end;
      if(start<locale.length)start++;
      let stop=start;
      while(stop<locale.length){
        let sub=stop;
        while(sub<locale.length&&locale[sub]!=='-')sub++;
        if(sub-stop===1||sub-stop===2)break;
        stop=sub;
        if(stop<locale.length)stop++;
      }
      if(stop>start&&locale[stop-1]==='-')stop--;
      if(stop===start)return undefined;
      const result=locale.slice(start,stop);
      if(key==='nu'&&!isValidNumberingSystem(result))return undefined;
      return result;
    }
    at=end+1;
  }
  return undefined;
}
function isRegionCode(s){return isRegionSubtag(s)}
function alnum48(s){return s.length>=4&&s.length<=8&&allOf(s,localeAlnum)}
// The region of a u-rg or u-sd value, upper case, or ''.
function subdivision(locale,key){
  const value=keywordValue(locale,key);
  if(value===undefined)return '';
  const parts=parseName(value.slice(0,63)).parts;
  let region='';
  if(parts.length===2&&isRegionCode(parts[0])&&alnum48(parts[1]))region=parts[0];
  else if(parts.length===1&&alnum48(parts[0])){
    const p=parts[0];
    if(isRegionCode(p.slice(0,3)))region=p.slice(0,3);
    else if(isRegionCode(p.slice(0,2)))region=p.slice(0,2);
  }
  return upper(region);
}
function likelyRegion(locale){
  const name=parseName(baseOf(locale));
  const maximal=maximizeName(name,name.language,name.script,name.region);
  return maximal===undefined?'':parseName(maximal).region;
}
// [override, region]: the rg override, then the region subtag, the sd
// subdivision, the likely region or 001.
function localeRegion(locale,explicit){
  const override=subdivision(locale,'rg');
  let region=explicit===undefined?'':explicit;
  if(region==='')region=subdivision(locale,'sd');
  if(region==='')region=likelyRegion(locale);
  if(region==='')region='001';
  return [override,region];
}
let calendarPreferences,timePreferences;
function pref(key,calendar){
  let table;
  if(calendar){if(calendarPreferences===undefined)calendarPreferences=data('meta','calendarPreferences');table=calendarPreferences}
  else{if(timePreferences===undefined)timePreferences=data('meta','timeData');table=timePreferences}
  const v=getOwn(table,key);
  return v===undefined?'':v.value;
}
function localePreference(locale,language,explicit,calendar){
  const regions=localeRegion(locale,explicit);
  let i=regions[0]===''||pref(regions[0],calendar)===''?1:0;
  for(;i<2;i++){
    let key=language;
    if(regions[i]!=='')key+='-'+regions[i];
    const found=pref(key.slice(0,63),calendar);
    if(found!=='')return found;
    const regional=pref(regions[i],calendar);
    if(regional!=='')return regional;
  }
  return '';
}
function infoObject(){return {}}
function defineData(o,name,value){define(o,name,{value,writable:true,enumerable:true,configurable:true})}
function localeInfo(record,method){
  let items=[];
  if(method==='timeZones'){
    if(record.region===undefined)return undefined;
    const zone=data('regionZone',record.region);
    if(zone!==null)push(items,zone);
  }else if(method==='textInfo'){
    let script=record.script===undefined?'':record.script;
    if(script===''){
      const name=parseName(baseOf(record.locale));
      const maximal=maximizeName(name,name.language,name.script,name.region);
      if(maximal!==undefined)script=parseName(maximal).script;
    }
    let direction;
    if(script!==''){
      const dir=getOwn(data('meta','scriptDirection'),script);
      if(dir!==undefined)direction=dir.value!==0?'rtl':'ltr';
    }
    const info=infoObject();
    defineData(info,'direction',direction);
    return info;
  }else if(method==='weekInfo'){
    const regions=localeRegion(record.locale,record.region);
    const weeks=data('meta','weekData');
    let wd=getOwn(weeks,regions[0]);
    if(wd===undefined)wd=getOwn(weeks,regions[1]);
    if(wd===undefined)wd=getOwn(weeks,'001');
    let first=1,start=6,end=7;
    if(wd!==undefined){first=wd.value[0];start=wd.value[1];end=wd.value[2]}
    const days=['mon','tue','wed','thu','fri','sat','sun'];
    for(let i=0;i<7;i++)if(record.firstDayOfWeek===days[i]){first=i+1;break}
    const included=[false,false,false,false,false,false,false];
    for(;;){included[start-1]=true;if(start===end)break;start=start%7+1}
    const info=infoObject();
    defineData(info,'firstDay',first);
    const weekend=[];
    for(let i=0;i<7;i++)if(included[i])push(weekend,i+1);
    defineData(info,'weekend',arrayOf(weekend));
    return info;
  }else if(method==='collations'){
    if(record.collation!==undefined)push(items,record.collation);
    else{
      const list=native('collations',record.locale);
      if(list!==undefined&&list!=='')items=split(list,' ');
    }
  }else if(method==='numberingSystems'){
    push(items,record.numberingSystem===undefined?'latn':record.numberingSystem);
  }else{
    const calendar=method==='calendars';
    const specified=calendar?record.calendar:record.hourCycle;
    if(specified!==undefined)push(items,specified);
    else{
      const list=localePreference(record.locale,record.language,record.region,calendar);
      const parts=list===''?[]:split(list,' ');
      const limit=calendar?16:8;
      for(let i=0;i<parts.length&&i<limit;i++){
        let item=parts[i];
        if(calendar){
          if(item==='gregorian')item='gregory';
          else if(item==='islamicc')item='islamic-civil';
          else if(item==='ethiopic-amete-alem')item='ethioaa';
          if(!contains(CALENDARS,item)||contains(items,item))continue;
        }
        push(items,item);
      }
      if(items.length===0)push(items,calendar?'gregory':'h23');
    }
  }
  return arrayOf(items);
}

function thisLocale(v){
  const record=LocaleSlots.get(v);
  if(record===undefined)throw new TypeErr('not an Intl.Locale object');
  return record;
}
localeTagOf=function(v){
  const record=LocaleSlots.get(v);
  return record===undefined?undefined:record.locale;
};
let plainRecords=create(null),plainCount=0;
function Locale(tag,options){
  if(new.target===undefined)throw new TypeErr('Intl.Locale must be called with new');
  if(typeof tag!=='string'&&!isObject(tag))throw new TypeErr('tag must be a string or object');
  const own=isObject(tag)?LocaleSlots.get(tag):undefined;
  const text=own!==undefined?own.locale:toTag(tag);
  let record;
  if(options===undefined){
    // Without options the record depends on the tag alone.
    const canonical=canonicalTag(text);
    let built=plainRecords[canonical];
    if(built===undefined){
      built=buildLocale(canonical,getOptionsObject(undefined));
      if(++plainCount>512){plainRecords=create(null);plainCount=1}
      plainRecords[canonical]=built;
    }
    // Records are not changed after building: locales share them.
    record=built;
  }else{
    options=getOptionsObject(options);
    record=buildLocale(canonicalTag(text),options);
  }
  const object=create(protoFrom(new.target,LocaleProto));
  LocaleSlots.set(object,record);
  return object;
}
const LocaleProto={};
function newLocale(tag){return new Locale(tag)}
methods(LocaleProto,{
  get language(){return thisLocale(this).language},
  get script(){return thisLocale(this).script},
  get region(){return thisLocale(this).region},
  get baseName(){return thisLocale(this).baseName},
  get variants(){return thisLocale(this).variants},
  get calendar(){return thisLocale(this).calendar},
  get collation(){return thisLocale(this).collation},
  get hourCycle(){return thisLocale(this).hourCycle},
  get numberingSystem(){return thisLocale(this).numberingSystem},
  get caseFirst(){return thisLocale(this).caseFirst},
  get numeric(){const n=thisLocale(this).numeric;return n<0?undefined:n!==0},
  get firstDayOfWeek(){return thisLocale(this).firstDayOfWeek},
  getCalendars(){return localeInfo(thisLocale(this),'calendars')},
  getTimeZones(){return localeInfo(thisLocale(this),'timeZones')},
  getTextInfo(){return localeInfo(thisLocale(this),'textInfo')},
  getWeekInfo(){return localeInfo(thisLocale(this),'weekInfo')},
  getCollations(){return localeInfo(thisLocale(this),'collations')},
  getHourCycles(){return localeInfo(thisLocale(this),'hourCycles')},
  getNumberingSystems(){return localeInfo(thisLocale(this),'numberingSystems')},
  maximize(){return newLocale(transformLocale(thisLocale(this).locale,false))},
  minimize(){return newLocale(transformLocale(thisLocale(this).locale,true))},
  toString(){return thisLocale(this).locale},
});
constructor(Locale,'Locale',1,LocaleProto);
