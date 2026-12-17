// Intl.RelativeTimeFormat (js_intl_relative.silk, js_intl_relative_data.silk,
// QuickJS intl/relativetimeformat.c): the pinned engine's own unit names for
// eleven languages, with the number formatted by Intl.NumberFormat.
const RT_UNITS=['second','minute','hour','day','week','month','quarter','year'];
const RT_STYLES=['long','short','narrow'];
const RT_NUMERIC=['always','auto'];
const RT_LANGUAGES=['en','de','fr','es','ja','zh','pl','ru','pt','ko','it'];
// Rows per language: long one, long other, short one, short other.
const RT_FORMS=[
  ['second','minute','hour','day','week','month','quarter','year'],
  ['seconds','minutes','hours','days','weeks','months','quarters','years'],
  ['sec.','min.','hr.','day','wk.','mo.','qtr.','yr.'],
  ['sec.','min.','hr.','days','wk.','mo.','qtrs.','yr.'],
  ['Sekunde','Minute','Stunde','Tag','Woche','Monat','Quartal','Jahr'],
  ['Sekunden','Minuten','Stunden','Tagen','Wochen','Monaten','Quartalen','Jahren'],
  ['Sek.','Min.','Std.','Tag','Wo.','Mon.','Quart.','J.'],
  ['Sek.','Min.','Std.','Tagen','Wo.','Mon.','Quart.','J.'],
  ['seconde','minute','heure','jour','semaine','mois','trimestre','an'],
  ['secondes','minutes','heures','jours','semaines','mois','trimestres','ans'],
  ['s','min','h','j','sem.','mois','trim.','an'],
  ['s','min','h','j','sem.','mois','trim.','ans'],
  ['segundo','minuto','hora','día','semana','mes','trimestre','año'],
  ['segundos','minutos','horas','días','semanas','meses','trimestres','años'],
  ['sg','min','h','d','sem.','m.','trim.','a.'],
  ['sg','min','h','d','sem.','m.','trim.','a.'],
  ['秒','分','時間','日','週間','か月','四半期','年'],
  ['秒','分','時間','日','週間','か月','四半期','年'],
  ['秒','分','時間','日','週間','か月','四半期','年'],
  ['秒','分','時間','日','週間','か月','四半期','年'],
  ['秒','分钟','小时','天','周','个月','个季度','年'],
  ['秒','分钟','小时','天','周','个月','个季度','年'],
  ['秒','分钟','小时','天','周','个月','个季度','年'],
  ['秒','分钟','小时','天','周','个月','个季度','年'],
  ['sekunda','minuta','godzina','dzień','tydzień','miesiąc','kwartał','rok'],
  ['sekundy','minuty','godziny','dni','tygodnie','miesiące','kwartały','lata'],
  ['sek.','min.','godz.','dzień','tydz.','mies.','kw.','r.'],
  ['sek.','min.','godz.','dni','tydz.','mies.','kw.','r.'],
  ['секунда','минута','час','день','неделя','месяц','квартал','год'],
  ['секунды','минуты','часа','дня','недели','месяца','квартала','года'],
  ['с','мин','ч','д','нед.','мес.','кв.','г.'],
  ['с','мин','ч','д','нед.','мес.','кв.','г.'],
  ['segundo','minuto','hora','dia','semana','mês','trimestre','ano'],
  ['segundos','minutos','horas','dias','semanas','meses','trimestres','anos'],
  ['seg.','min.','h.','dia','sem.','mês','trim.','a.'],
  ['seg.','min.','h.','dias','sem.','meses','trim.','a.'],
  ['초','분','시간','일','주','개월','분기','년'],
  ['초','분','시간','일','주','개월','분기','년'],
  ['초','분','시간','일','주','개월','분기','년'],
  ['초','분','시간','일','주','개월','분기','년'],
  ['secondo','minuto','ora','giorno','settimana','mese','trimestre','anno'],
  ['secondi','minuti','ore','giorni','settimane','mesi','trimestri','anni'],
  ['s','min','h','g','sett.','mese','trim.','a.'],
  ['s','min','h','g','sett.','mesi','trim.','a.'],
];
// [future, past] per language.
const RT_PREFIXES=[['in ',''],['in ','vor '],['dans ','il y a '],['dentro de ','hace '],['',''],['',''],['za ',''],
  ['через ',''],['em ','há '],['',''],['tra ','']];
const RT_SUFFIXES=[['',' ago'],['',''],['',''],['',''],['後','前'],['后','前'],['',' temu'],['',' назад'],['',''],
  [' 후',' 전'],['',' fa']];
// Polish long forms by class: one, few, many, other.
const RT_PL_LONG=[
  ['sekundę','minutę','godzinę','dzień','tydzień','miesiąc','kwartał','rok'],
  ['sekundy','minuty','godziny','dni','tygodnie','miesiące','kwartały','lata'],
  ['sekund','minut','godzin','dni','tygodni','miesięcy','kwartałów','lat'],
  ['sekundy','minuty','godziny','dnia','tygodnia','miesiąca','kwartału','roku'],
];
const RT_EN_NARROW=['s','m','h','d','w','mo','q','y'];
const RT_PL_NARROW=['s','min','g.','d','tyg.','mies.','kw.','lat'];
const RT_PL_SHORT=['sek.','min','godz.','dni','tyg.','mies.','kw.','lat'];
const RT_AUTO_ZERO=['now','this minute','this hour','today','this week','this month','this quarter','this year'];
const RT_AUTO_PAST=[
  ['','','','yesterday','last week','last month','last quarter','last year'],
  ['','','','gestern','letzte Woche','letzten Monat','','letztes Jahr'],
  ['','','','hier','la semaine dernière','le mois dernier','','l’année dernière'],
  ['','','','ayer','la semana pasada','el mes pasado','','el año pasado'],
  ['','','','昨日','先週','先月','','昨年'],
];
const RT_AUTO_FUTURE=[
  ['','','','tomorrow','next week','next month','next quarter','next year'],
  ['','','','morgen','nächste Woche','nächsten Monat','','nächstes Jahr'],
  ['','','','demain','la semaine prochaine','le mois prochain','','l’année prochaine'],
  ['','','','mañana','la próxima semana','el próximo mes','','el próximo año'],
  ['','','','明日','来週','来月','','来年'],
];
const rtSlots=slots();

function rtStarts(text,prefix){return text.slice(0,prefix.length)===prefix}
const rtLanguage=memo(function(locale){
  for(let i=0;i<RT_LANGUAGES.length;i++)if(rtStarts(locale,RT_LANGUAGES[i]))return i;
  return 0;
});
const rtPolish=memo(function(locale){return rtStarts(locale,'pl')});
// Classes: one, few, many, other.
function rtPlural(polish,value){
  const n=abs(value);
  if(n===1)return 0;
  if(!polish||trunc(n)!==n)return 3;
  const ten=n%10,hundred=n%100;
  if(ten>=2&&ten<=4&&(hundred<12||hundred>14))return 1;
  return 2;
}
function rtUnitForm(locale,style,unit,category){
  if(rtPolish(locale)){
    if(style===0)return RT_PL_LONG[category][unit];
    if(unit===3||unit===7)return RT_PL_LONG[category][unit];
    if(unit===4)return category===0?'tydz.':'tyg.';
    return style===2?RT_PL_NARROW[unit]:RT_PL_SHORT[unit];
  }
  if(style===2&&rtStarts(locale,'en'))return RT_EN_NARROW[unit];
  let row=rtLanguage(locale)*4;
  if(style!==0)row+=2;
  if(category!==0)row+=1;
  return RT_FORMS[row][unit];
}
function rtAutoException(locale,unit,value){
  if(rtPolish(locale))return '';
  let language=rtLanguage(locale);
  if(language>4)language=0;
  if(value===0)return language===0?RT_AUTO_ZERO[unit]:'';
  if(value===-1)return RT_AUTO_PAST[language][unit];
  if(value===1)return RT_AUTO_FUTURE[language][unit];
  return '';
}
function rtValidNumberingSystem(text){
  if(text.length===0)return false;
  const parts=split(text,'-');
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

function rtRecord(locales,options){
  const r={locale:extractLocale(locales),numberingSystem:'latn',style:0,numeric:0,number:undefined};
  // The reference canonicalizes twice, and both traversals are observable.
  const canonical=firstLocale(locales);
  const extension=canonical===undefined?undefined:unicodeKey(canonical,'nu');
  if(extension!==undefined)r.numberingSystem=extension;
  let explicit=false;
  if(options!==undefined){
    const o=toObj(options);
    stringOption(o,'localeMatcher',['lookup','best fit'],1);
    const ns=o.numberingSystem;
    if(ns!==undefined){
      const text=toTag(ns);
      if(!rtValidNumberingSystem(text))throw new RangeErr('invalid numberingSystem option');
      if(contains(NUMBERING_SYSTEMS,text)){explicit=true;r.numberingSystem=text}
    }
    r.style=stringOption(o,'style',RT_STYLES,0);
    r.numeric=stringOption(o,'numeric',RT_NUMERIC,0);
  }
  if(extension!==undefined&&(!explicit||extension===r.numberingSystem))r.locale+='-u-nu-'+extension;
  return r;
}
function rtOf(o){
  const r=rtSlots.get(o);
  if(r===undefined)throw new TypeErr('incompatible Intl receiver');
  return r;
}
// RelativeTimeFormat resolves only singular and plural unit names.
// Unit names already resolved: the steps below are pure in the string.
const rtUnitNames=create(null);
function rtUnit(value){
  if(typeof value==='string'){
    const known=rtUnitNames[value];
    if(known!==undefined)return known;
  }
  const unit=rtUnitUncached(value);
  if(typeof value==='string')rtUnitNames[value]=unit;
  return unit;
}
function rtUnitUncached(value){
  const text=toStr(value);
  if(text.indexOf('\0')!==-1)throw new RangeErr('invalid unit');
  let length=text.length>15?15:text.length;
  if(length>0&&text[length-1]==='s')length--;
  const name=text.slice(0,length);
  for(let i=0;i<8;i++)if(RT_UNITS[i]===name)return i;
  throw new RangeErr('invalid unit');
}
function rtNumber(r,value){
  if(r.number===undefined){
    const options={};
    options.numberingSystem=r.numberingSystem;
    if(rtStarts(r.locale,'pl'))options.useGrouping='min2';
    r.number=numberFormatCreate(r.locale,options);
  }
  return numberFormatFormat(r.number,abs(value));
}
function rtPart(array,kind,text,unit){
  const item={};
  item.type=kind;
  item.value=text;
  if(unit!=='')item.unit=unit;
  push(array,item);
}
// ASCII digits and the locale's own separators, like the reference.
function rtNumberParts(array,r,text,unit){
  const sym=localeData(r.locale).symbols,decimal=sym.decimal,group=sym.group;
  const at=(i,p)=>p.length!==0&&text.slice(i,i+p.length)===p;
  let cursor=0,fraction=false;
  while(cursor<text.length&&text.charCodeAt(cursor)!==0){
    const start=cursor;
    let kind='';
    const c=text.charCodeAt(cursor);
    if(at(cursor,group)){kind='group';cursor+=group.length}
    else if(at(cursor,decimal)){kind='decimal';fraction=true;cursor+=decimal.length}
    else if(c>=48&&c<=57){
      kind=fraction?'fraction':'integer';
      while(cursor<text.length&&text.charCodeAt(cursor)>=48&&text.charCodeAt(cursor)<=57)cursor++;
    }else cursor++;
    if(kind!=='')rtPart(array,kind,text.slice(start,cursor),unit);
  }
}
function rtFormat(r,value,unitValue,parts){
  value=toNum(value);
  if(value!==value||value===1/0||value===-1/0)throw new RangeErr('invalid value');
  const unit=rtUnit(unitValue);
  const array=parts?[]:undefined;
  if(r.numeric===1){
    const exception=rtAutoException(r.locale,unit,value);
    if(exception!==''){
      if(!parts)return exception;
      rtPart(array,'literal',exception,'');
      return array;
    }
  }
  const unitText=rtUnitForm(r.locale,r.style,unit,rtPlural(rtPolish(r.locale),value));
  const language=rtLanguage(r.locale);
  const past=value<0||(value===0&&1/value<0)?1:0;
  const prefix=RT_PREFIXES[language][past],suffix=RT_SUFFIXES[language][past];
  const numberText=rtNumber(r,value);
  if(!parts)return prefix+numberText+' '+unitText+suffix;
  if(prefix!=='')rtPart(array,'literal',prefix,'');
  rtNumberParts(array,r,numberText,RT_UNITS[unit]);
  rtPart(array,'literal',' '+unitText+suffix,'');
  return array;
}

function RelativeTimeFormat(locales,options){
  if(new.target===undefined)throw new TypeErr('constructor requires new');
  const record=rtRecord(locales,options);
  const o=create(protoFrom(new.target,RelativeTimeFormatPrototype));
  rtSlots.set(o,record);
  return o;
}
const RelativeTimeFormatPrototype={};
methods(RelativeTimeFormatPrototype,{
  format(value,unit){return rtFormat(rtOf(this),value,unit,false)},
  formatToParts(value,unit){return rtFormat(rtOf(this),value,unit,true)},
  resolvedOptions(){
    const r=rtOf(this);
    const out={};
    const put=(name,value)=>define(out,name,{value,writable:true,enumerable:true,configurable:true});
    put('locale',r.locale);
    put('style',RT_STYLES[r.style]);
    put('numeric',RT_NUMERIC[r.numeric]);
    put('numberingSystem',r.numberingSystem);
    return out;
  },
});
constructor(RelativeTimeFormat,'RelativeTimeFormat',0,RelativeTimeFormatPrototype);
method(RelativeTimeFormat,'supportedLocalesOf',{supportedLocalesOf(locales,options){return supportedLocalesOf(locales,options)}}.supportedLocalesOf,1);
