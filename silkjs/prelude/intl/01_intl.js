// Intl.getCanonicalLocales, Intl.supportedValuesOf and the locale-aware
// String case methods (intl.c:1565-1640, js_intl_common.silk valuesBody).
const CALENDARS=['buddhist','chinese','coptic','dangi','ethioaa','ethiopic','gregory','hebrew','indian',
  'islamic-civil','islamic-tbla','islamic-umalqura','iso8601','japanese','persian','roc'];
const COLLATIONS=['compat','dict','emoji','eor','phonebk','phonetic','pinyin','searchjl','stroke','trad','unihan','zhuyin'];
const SIMPLE_UNITS=['acre','bit','byte','celsius','centimeter','day','degree','fahrenheit','fluid-ounce','foot',
  'gallon','gigabit','gigabyte','gram','hectare','hour','inch','kilobit','kilobyte','kilogram','kilometer','liter',
  'megabit','megabyte','meter','microsecond','mile','mile-scandinavian','milliliter','millimeter','millisecond',
  'minute','month','nanosecond','ounce','percent','petabyte','pound','second','stone','terabit','terabyte','week',
  'yard','year'];
// Time zone identifiers come from the shared zone database (time_zone.vel).
function timeZoneNames(){
  const text=native('timeZones');
  if(text===undefined||text==='')return [];
  const list=split(text,'\n');
  if(list[list.length-1]==='')list.length--;
  return list;
}
methods(Intl,{
  getCanonicalLocales(locales){return arrayOf(localeList(locales))},
  supportedValuesOf(key){
    const k=toTag(key);
    let list;
    if(k==='calendar')list=CALENDARS;
    else if(k==='collation')list=COLLATIONS;
    else if(k==='currency')list=data('meta','currencies');
    else if(k==='numberingSystem')list=NUMBERING_SYSTEMS;
    else if(k==='timeZone')list=timeZoneNames();
    else if(k==='unit')list=SIMPLE_UNITS;
    else throw new RangeErr('invalid key: '+k);
    return arrayOf(list);
  },
});

// js_intl_get_string_locale_lang: 1 for Turkish and Azeri, 2 for
// Lithuanian, else 0.
function caseLanguage(locales){
  const first=firstLocale(locales);
  if(first===undefined)return 0;
  const two=lower(first.slice(0,2));
  if(two==='tr'||two==='az')return 1;
  return two==='lt'?2:0;
}
function thisString(v){
  if(v===null||v===undefined)throw new TypeErr('null or undefined are forbidden');
  return toStr(v);
}
const stringProto=Str.prototype;
methods(stringProto,{
  toLocaleUpperCase(){
    const language=caseLanguage(arguments[0]);
    return native('case',thisString(this),false,language);
  },
  toLocaleLowerCase(){
    const language=caseLanguage(arguments[0]);
    return native('case',thisString(this),true,language);
  },
});
