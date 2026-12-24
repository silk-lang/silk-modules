// Intl.DateTimeFormat and the Date.prototype.toLocale*String methods.
// Ports js_intl_datetimeformat*.silk, js_intl_locale_info.silk (hour cycles,
// calendars), intl_date_skeleton.silk, intl_datetime_glue.silk,
// intl_day_period.silk, intl_zone_name.silk, intl_algorithmic_numbers.silk
// and the calendar arithmetic of silk.time.calendar, all pinned to QuickJS
// intl/datetimeformat.c. CLDR tables: dtskel, dtglue, dtperiod, dtzone and
// dtmisc (intl_gen/datetime.py). Time zones: intl_native_datetime.silk.
//
// temporalKind() classifies a value as Temporal.Instant (1), PlainDate (3),
// PlainDateTime (4), PlainTime (5), PlainYearMonth (6), PlainMonthDay (7) or
// ZonedDateTime (8), and temporalFormattable() reads its epoch milliseconds,
// through the Temporal prelude's handshake in 62_temporal.js.

// Option values, js_intl_datetimeformat_options_tables.silk.
const DT_WIDTH=['narrow','short','long'];
const DT_NUMBER=['2-digit','numeric'];
const DT_MONTH=['2-digit','numeric','narrow','short','long'];
const DT_CYCLE=['h11','h12','h23','h24'];
const DT_STYLE=['full','long','medium','short'];
const DT_ZONE=['short','long','shortOffset','longOffset','shortGeneric','longGeneric'];
const CAL_NAMES=['buddhist','chinese','coptic','dangi','ethioaa','ethiopic','gregory','hebrew','indian',
  'islamic-civil','islamic-tbla','islamic-umalqura','iso8601','japanese','persian','roc'];
const CAL_BUDDHIST=0,CAL_CHINESE=1,CAL_COPTIC=2,CAL_DANGI=3,CAL_ETHIOAA=4,CAL_ETHIOPIC=5,CAL_GREGORY=6,
  CAL_HEBREW=7,CAL_INDIAN=8,CAL_ISLAMIC_CIVIL=9,CAL_ISLAMIC_TBLA=10,CAL_ISLAMIC_UMALQURA=11,CAL_ISO8601=12,
  CAL_JAPANESE=13,CAL_PERSIAN=14,CAL_ROC=15;
const ERA_UNKNOWN=0,ERA_CE=1,ERA_BCE=2,ERA_BE=3,ERA_AM=4,ERA_AA=5,ERA_SHAKA=6,ERA_AP=7,ERA_AH=8,ERA_BH=9,
  ERA_ROC=10,ERA_BROC=11,ERA_MEIJI=12,ERA_TAISHO=13,ERA_SHOWA=14,ERA_HEISEI=15,ERA_REIWA=16;
const FALLBACK_SYMBOL=NF_FALLBACK;
const dateNow=Dt.now;

// An own data property of a table record, never an inherited one.
function own(o,key){
  if(o===null||o===undefined)return undefined;
  const d=getOwn(o,key);
  return d===undefined?undefined:d.value;
}
function digitCode(c){return c>=48&&c<=57}
function letterCode(c){c|=32;return c>=97&&c<=122}
// The text up to its first NUL, as the reference copies options into C strings.
function cString(s){const at=s.indexOf('\0');return at===-1?s:s.slice(0,at)}

// ---------------------------------------------------------------------------
// Locale preferences, js_intl_locale_info.silk.

function dtParseBase(locale){
  const parts=split(locale,'-');
  const r={language:lower(parts[0]),script:'',region:''};
  let i=1;
  if(i<parts.length&&parts[i].length===4&&isAlpha(parts[i])){r.script=parts[i];i++}
  if(i<parts.length&&((parts[i].length===2&&isAlpha(parts[i]))||(parts[i].length===3&&isDigit(parts[i])))){r.region=upper(parts[i])}
  return r;
}
function dtLikelyRegion(base){
  const tries=[];
  if(base.script!=='')push(tries,base.language+'-'+base.script);
  push(tries,base.language);
  if(base.script!=='')push(tries,'und-'+base.script);
  for(let i=0;i<tries.length;i++){
    const full=data('likely',tries[i]);
    if(typeof full==='string'){
      const r=dtParseBase(full).region;
      if(r!=='')return r;
    }
  }
  return '';
}
// The region a locale's preferences come from: its region subtag, or the
// one its likely subtags add, else 001.
function preferenceRegionUncached(locale){
  const base=dtParseBase(stripExtensions(locale));
  if(base.region!=='')return base;
  base.region=dtLikelyRegion(base);
  if(base.region==='')base.region='001';
  return base;
}
const preferenceRegionCached=memo(preferenceRegionUncached);
function preferenceRegion(locale){return preferenceRegionCached(locale)}
let dtTimeData,dtCalendarPrefs;
function dtLocalePreference(locale,calendar){
  const table=calendar
    ?(dtCalendarPrefs===undefined?(dtCalendarPrefs=data('meta','calendarPreferences')):dtCalendarPrefs)
    :(dtTimeData===undefined?(dtTimeData=data('meta','timeData')):dtTimeData);
  const base=preferenceRegion(locale);
  let found=own(table,base.language+'-'+base.region);
  if(typeof found==='string'&&found!=='')return found;
  found=own(table,base.region);
  return typeof found==='string'?found:'';
}
// The default hour cycle (0 h11 .. 3 h24): the most preferred for kind 0,
// the first 12-hour one for 1, the first 24-hour one for 2.
function localeHourCycleUncached(locale,kind){
  const list=dtLocalePreference(locale,false);
  for(let at=0;at+3<=list.length;at+=4){
    if(list[at]!=='h')continue;
    const v=list.slice(at,at+3);
    const cycle=v==='h11'?0:v==='h12'?1:v==='h24'?3:2;
    if(kind===0||(kind===1&&cycle<2)||(kind===2&&cycle>=2))return cycle;
  }
  return kind===1?1:2;
}
const localeHourCycleCached=memo(key=>localeHourCycleUncached(key.slice(1),+key[0]));
function localeHourCycle(locale,kind){return localeHourCycleCached(kind+locale)}
function calendarIndex(name){
  const at=indexOf(CAL_NAMES,name);
  if(at!==-1)return at;
  if(name==='ethiopic-amete-alem')return CAL_ETHIOAA;
  if(name==='islamicc')return CAL_ISLAMIC_CIVIL;
  return -1;
}
function defaultCalendarUncached(locale){
  const list=dtLocalePreference(locale,true);
  const space=list.indexOf(' ');
  const found=calendarIndex(space===-1?list:list.slice(0,space));
  return found===-1?CAL_GREGORY:found;
}
const defaultCalendarCached=memo(defaultCalendarUncached);
function defaultCalendar(locale){return defaultCalendarCached(locale)}
function zoneRegion(locale){return preferenceRegion(locale).region}
// The calendar option, case-insensitively, as js_intl_datetimeformat_options.silk.
function calendarOption(text){
  const name=lower(cString(text));
  if(name==='islamicc')return CAL_ISLAMIC_CIVIL;
  if(name==='ethiopic-amete-alem')return CAL_ETHIOAA;
  return indexOf(CAL_NAMES,name.length>63?name.slice(0,63):name);
}
// Unicode type values: alphanumeric subtags of 3 to 8 characters.
function localeType(text){
  const s=cString(text);
  let size=0;
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    if(digitCode(c)||letterCode(c)){if(++size>8)return false}
    else if(c===45){if(size<3)return false;size=0}
    else return false;
  }
  return size>=3;
}

// CLDR tables keyed by locale: the nearest entry, dropping extensions and
// then trailing subtags (intl_cldr_locale.silk).
function cldrTag(locale){
  let end=locale.length;
  for(let at=0;at+2<locale.length;at++)if(locale[at]==='-'&&locale[at+2]==='-'){end=at;break}
  return lower(locale.slice(0,end));
}
function cldrLookupUncached(table,prefix,locale){
  let tag=cldrTag(locale);
  while(tag.length){
    if(data(table,prefix+tag)!==null)return tag;
    const at=tag.lastIndexOf('-');
    tag=at===-1?'':tag.slice(0,at);
  }
  return undefined;
}
const cldrLookupCached=memo(key=>{const a=key.indexOf('\n'),b=key.indexOf('\n',a+1);const tag=cldrLookupUncached(key.slice(0,a),key.slice(a+1,b),key.slice(b+1));return tag===undefined?null:tag});
function cldrLookup(table,prefix,locale){const tag=cldrLookupCached(table+'\n'+prefix+'\n'+locale);return tag===null?undefined:tag}
function cldrRecord(table,prefix,locale){
  const tag=cldrLookup(table,prefix,locale);
  return data(table,prefix+(tag===undefined?'und':tag));
}

let numberingDefaults,numberingLocales;
function defaultNumberingUncached(locale){
  if(numberingDefaults===undefined){
    numberingDefaults=data('dtmisc','numbering');
    numberingLocales=create(null);
    const list=data('dtmisc','numberingLocales');
    for(let i=0;i<list.length;i++)numberingLocales[list[i]]=true;
  }
  let tag=cldrTag(locale);
  while(tag.length){
    if(numberingLocales[tag]===true){
      const v=own(numberingDefaults,tag);
      return v===undefined?'latn':v;
    }
    const at=tag.lastIndexOf('-');
    tag=at===-1?'':tag.slice(0,at);
  }
  return 'latn';
}
const defaultNumberingCached=memo(defaultNumberingUncached);
function defaultNumbering(locale){return defaultNumberingCached(locale)}
function numberingOption(text){
  const v=cString(text);
  return contains(NUMBERING_SYSTEMS,v)?v:undefined;
}

// ---------------------------------------------------------------------------
// Calendars, silk.time.calendar and temporal_calendar.silk. Days count from
// 1970-01-01.

function floorDiv(a,b){return floor(a/b)}
function floorMod(a,b){return a-floor(a/b)*b}
function isoLeap(y){return (y%4===0&&y%100!==0)||y%400===0}
const ISO_MONTH_DAYS=[0,31,28,31,30,31,30,31,31,30,31,30,31];
function isoMonthDays(y,m){return m===2&&isoLeap(y)?29:ISO_MONTH_DAYS[m]}
function daysFromCivil(y,m,d){
  y-=m<=2?1:0;
  const era=floorDiv(y,400);
  const yoe=y-era*400;
  const doy=floorDiv(153*(m+(m>2?-3:9))+2,5)+d-1;
  const doe=yoe*365+floorDiv(yoe,4)-floorDiv(yoe,100)+doy;
  return era*146097+doe-719468;
}
function civilFromDays(z){
  z+=719468;
  const era=floorDiv(z,146097);
  const doe=z-era*146097;
  const yoe=floorDiv(doe-floorDiv(doe,1460)+floorDiv(doe,36524)-floorDiv(doe,146096),365);
  const doy=doe-(365*yoe+floorDiv(yoe,4)-floorDiv(yoe,100));
  const mp=floorDiv(5*doy+2,153);
  const d=doy-floorDiv(153*mp+2,5)+1;
  const m=mp<10?mp+3:mp-9;
  return {year:yoe+era*400+(m<=2?1:0),month:m,day:d};
}
const COPTIC_EPOCH=-615558,ETHIOPIC_EPOCH=-716367,HEBREW_EPOCH=-2092590,PERSIAN_EPOCH=-492268,ISLAMIC_EPOCH=-492148;
let calendarTables;
function calTable(name){
  if(calendarTables===undefined)calendarTables=create(null);
  let t=calendarTables[name];
  if(t===undefined)t=calendarTables[name]=data('dtmisc',name);
  return t;
}
function isoBased(cal){return cal===CAL_GREGORY||cal===CAL_ISO8601||cal===CAL_BUDDHIST||cal===CAL_ROC||cal===CAL_JAPANESE}
function lunarCal(cal){return cal===CAL_CHINESE||cal===CAL_DANGI}
function copticFamily(cal){return cal===CAL_COPTIC||cal===CAL_ETHIOPIC||cal===CAL_ETHIOAA}
function isoOffset(cal){return cal===CAL_BUDDHIST?543:cal===CAL_ROC?-1911:0}
function lunarEntry(cal,year){
  const index=year-1800;
  if(index<0||index>400)return -1;
  return calTable(cal===CAL_DANGI?'DANGI_YEARS':'CHINESE_YEARS')[index];
}
function lunarLeap(entry){return (entry>>6)&15}
function lunarLength(entry,index){return (entry>>(10+index))&1?30:29}
function hasYear(cal,year){
  if(year< -400000||year>400000)return false;
  return lunarCal(cal)?lunarEntry(cal,year)>=0:true;
}
function hebrewLeap(year){return floorMod(7*year+1,19)<7}
function hebrewStart(year){
  const months=floorDiv(235*year-234,19);
  const parts=months*13753+12084;
  const whole=floorDiv(parts,25920);
  let day=months*29+whole;
  const rest=parts-whole*25920;
  const weekday=floorMod(day,7);
  if(weekday===2||weekday===4||weekday===6)day++;
  else if(weekday===1&&rest>=16404&&!hebrewLeap(year))day+=2;
  else if(weekday===0&&rest>=23269&&hebrewLeap(year-1))day++;
  return day;
}
function islamicLeap(year){return floorMod(11*year+14,30)<11}
function umalquraTable(year){return year>=1300&&year<=1600}
function persianEarly(year){
  if(year<1503||year>2988)return 0;
  const list=calTable('PERSIAN_EARLY_YEARS');
  for(let i=0;i<list.length;i++){if(list[i]===year)return 1;if(list[i]>year)return 0}
  return 0;
}
function yearStart(cal,year){
  if(isoBased(cal))return daysFromCivil(year-isoOffset(cal),1,1);
  if(cal===CAL_COPTIC)return COPTIC_EPOCH+365*(year-1)+floorDiv(year,4);
  if(cal===CAL_ETHIOPIC)return ETHIOPIC_EPOCH+365*(year-1)+floorDiv(year,4);
  if(cal===CAL_ETHIOAA)return ETHIOPIC_EPOCH+365*(year-5501)+floorDiv(year-5500,4);
  if(cal===CAL_HEBREW)return HEBREW_EPOCH+hebrewStart(year);
  if(cal===CAL_INDIAN){
    const iso=year+78;
    return daysFromCivil(iso,3,isoLeap(iso)?21:22);
  }
  if(cal===CAL_PERSIAN)return PERSIAN_EPOCH+365*(year-1)+floorDiv(8*year+21,33)-persianEarly(year);
  if(lunarCal(cal)){
    const entry=lunarEntry(cal,year);
    return daysFromCivil(year,(entry&1)+1,((entry>>1)&31)+1);
  }
  if(cal===CAL_ISLAMIC_UMALQURA&&umalquraTable(year))return ISLAMIC_EPOCH+calTable('UMALQURA_STARTS')[year-1300];
  const start=ISLAMIC_EPOCH+354*(year-1)+floorDiv(11*year+3,30);
  return cal===CAL_ISLAMIC_TBLA?start-1:start;
}
function monthsIn(cal,year){
  if(copticFamily(cal))return 13;
  if(cal===CAL_HEBREW)return hebrewLeap(year)?13:12;
  if(lunarCal(cal)&&lunarLeap(lunarEntry(cal,year))!==0)return 13;
  return 12;
}
function yearLength(cal,year){
  if(lunarCal(cal)){
    const entry=lunarEntry(cal,year),months=monthsIn(cal,year);
    let days=0;
    for(let i=0;i<months;i++)days+=lunarLength(entry,i);
    return days;
  }
  return yearStart(cal,year+1)-yearStart(cal,year);
}
function monthLength(cal,year,month){
  if(isoBased(cal))return isoMonthDays(year-isoOffset(cal),month);
  if(copticFamily(cal))return month<13?30:yearLength(cal,year)-360;
  if(cal===CAL_PERSIAN)return month<=6?31:month<=11?30:yearLength(cal,year)-336;
  if(cal===CAL_INDIAN)return month===1?yearLength(cal,year)-335:month<=6?31:30;
  if(lunarCal(cal))return lunarLength(lunarEntry(cal,year),month-1);
  if(cal===CAL_HEBREW){
    const leap=hebrewLeap(year),length=yearLength(cal,year);
    if(month===1||month===5)return 30;
    if(month===2)return length===355||length===385?30:29;
    if(month===3)return length===353||length===383?29:30;
    if(month===4)return 29;
    return leap===(month%2===0)?30:29;
  }
  if(cal===CAL_ISLAMIC_UMALQURA&&umalquraTable(year))return 29+((calTable('UMALQURA_MONTHS')[year-1300]>>(12-month))&1);
  if(month===12)return islamicLeap(year)?30:29;
  return month%2===1?30:29;
}
function yearOfDay(cal,day){
  let year;
  if(cal===CAL_COPTIC)year=floorDiv(4*(day-COPTIC_EPOCH),1461)+1;
  else if(cal===CAL_ETHIOPIC)year=floorDiv(4*(day-ETHIOPIC_EPOCH),1461)+1;
  else if(cal===CAL_ETHIOAA)year=floorDiv(4*(day-ETHIOPIC_EPOCH),1461)+5501;
  else if(cal===CAL_HEBREW){
    const months=floorDiv((day-HEBREW_EPOCH)*25920,765433);
    year=floorDiv(19*months+234,235)+1;
  }else if(cal===CAL_PERSIAN)year=floorDiv(33*(day-PERSIAN_EPOCH)+3,12053)+1;
  else if(cal===CAL_INDIAN)year=civilFromDays(day).year-78;
  else if(lunarCal(cal)){
    year=civilFromDays(day).year;
    if(!hasYear(cal,year)){
      if(!hasYear(cal,year-1))return undefined;
      year--;
      if(day>=yearStart(cal,year)+yearLength(cal,year))return undefined;
      return year;
    }
    if(day<yearStart(cal,year)){
      if(!hasYear(cal,year-1))return undefined;
      year--;
    }
    return year;
  }else year=floorDiv(30*(day-ISLAMIC_EPOCH)+10646,10631);
  while(yearStart(cal,year)>day)year--;
  while(yearStart(cal,year+1)<=day)year++;
  return year;
}
// The calendar date of an ISO date (ti_iso_to_calendar_date), or the ISO
// date where the calendar has no data.
function isoToCalendar(cal,y,m,d){
  if(cal===CAL_BUDDHIST)return {year:y+543,month:m,day:d};
  if(cal===CAL_ROC)return {year:y-1911,month:m,day:d};
  if(isoBased(cal)||cal<0)return {year:y,month:m,day:d};
  const day=daysFromCivil(y,m,d);
  const year=yearOfDay(cal,day);
  if(year===undefined)return {year:y,month:m,day:d};
  let rest=day-yearStart(cal,year);
  const months=monthsIn(cal,year);
  let month=1;
  while(month<months){
    const length=monthLength(cal,year,month);
    if(rest<length)break;
    rest-=length;
    month++;
  }
  return {year,month,day:rest+1};
}
function leapNumber(cal,year){
  if(cal===CAL_HEBREW)return hebrewLeap(year)?5:0;
  if(lunarCal(cal))return lunarLeap(lunarEntry(cal,year));
  return 0;
}
// The month code of an ordinal month of the Chinese, Dangi and Hebrew calendars.
function monthCode(cal,year,month){
  if((cal===CAL_HEBREW||lunarCal(cal))&&month>=1&&month<=13&&hasYear(cal,year)){
    const leap=leapNumber(cal,year);
    if(leap===0||month<=leap)return {code:month,leap:false};
    if(month===leap+1)return {code:leap,leap:true};
    return {code:month-1,leap:false};
  }
  return {code:month,leap:false};
}
// The ISO year in which the Chinese or Dangi year of an ISO date starts.
function relatedYear(cal,y,m,d){
  const lunar=cal===CAL_DANGI?CAL_DANGI:CAL_CHINESE;
  if(hasYear(lunar,y)){
    const first=civilFromDays(yearStart(lunar,y));
    if(first.year===y&&(m<first.month||(m===first.month&&d<first.day)))return y-1;
  }
  return y;
}
function japaneseEra(y,m,d){
  if(y<=0)return ERA_BCE;
  if(y<1873)return ERA_CE;
  if(y<1912||(y===1912&&(m<7||(m===7&&d<30))))return ERA_MEIJI;
  if(y<1926||(y===1926&&(m<12||(m===12&&d<25))))return ERA_TAISHO;
  if(y<1989||(y===1989&&(m<1||(m===1&&d<8))))return ERA_SHOWA;
  if(y<2019||(y===2019&&(m<5||(m===5&&d<1))))return ERA_HEISEI;
  return ERA_REIWA;
}
function japaneseOffset(era){
  return era===ERA_MEIJI?1867:era===ERA_TAISHO?1911:era===ERA_SHOWA?1925:era===ERA_HEISEI?1988:era===ERA_REIWA?2018:0;
}
function calendarEra(cal,isoYear){
  if(cal===CAL_GREGORY)return isoYear>=1?ERA_CE:ERA_BCE;
  if(cal===CAL_BUDDHIST)return ERA_BE;
  if(cal===CAL_COPTIC||cal===CAL_HEBREW)return ERA_AM;
  if(cal===CAL_ETHIOAA)return ERA_AA;
  if(cal===CAL_ETHIOPIC)return isoYear>=1?ERA_AM:ERA_AA;
  if(cal===CAL_INDIAN)return ERA_SHAKA;
  if(cal===CAL_PERSIAN)return ERA_AP;
  if(cal===CAL_ISLAMIC_CIVIL||cal===CAL_ISLAMIC_TBLA||cal===CAL_ISLAMIC_UMALQURA)return isoYear>=1?ERA_AH:ERA_BH;
  if(cal===CAL_ROC)return isoYear>=1912?ERA_ROC:ERA_BROC;
  return ERA_UNKNOWN;
}
function eraAndYear(cal,isoYear,isoMonth,isoDay,calYear){
  let era=calendarEra(cal,isoYear),year=calYear;
  if(cal===CAL_JAPANESE){
    era=japaneseEra(isoYear,isoMonth,isoDay);
    year=era===ERA_BCE?1-isoYear:isoYear-japaneseOffset(era);
  }else if(cal===CAL_ETHIOPIC){
    era=calYear>=1?ERA_AM:ERA_AA;
    if(calYear<1)year=calYear+5500;
  }else if(cal===CAL_ISLAMIC_CIVIL||cal===CAL_ISLAMIC_TBLA||cal===CAL_ISLAMIC_UMALQURA){
    era=calYear>=1?ERA_AH:ERA_BH;
    if(calYear<1)year=1-calYear;
  }else if(cal===CAL_GREGORY)year=isoYear>=1?isoYear:1-isoYear;
  else if(cal===CAL_ROC)year=isoYear>=1912?isoYear-1911:1912-isoYear;
  return {era,year};
}

// ---------------------------------------------------------------------------
// CLDR patterns and names per locale and calendar (intl_date_skeleton.silk).

const F_ERA=1,F_YEAR=2,F_MONTH=3,F_WEEKDAY=4,F_DAY=5,F_HOUR12=6,F_HOUR24=7,F_MINUTE=8,F_SECOND=9,F_PERIOD=10,F_AMPM=11,F_ZONE=12;
const NO_MATCH=1000000;
function fieldKind(c){
  switch(c){
    case 'G':return F_ERA;
    case 'y':case 'Y':case 'u':case 'r':return F_YEAR;
    case 'M':case 'L':return F_MONTH;
    case 'E':case 'c':case 'e':return F_WEEKDAY;
    case 'd':return F_DAY;
    case 'h':case 'K':return F_HOUR12;
    case 'H':case 'k':return F_HOUR24;
    case 'm':return F_MINUTE;
    case 's':return F_SECOND;
    case 'B':case 'b':return F_PERIOD;
    case 'a':return F_AMPM;
    case 'z':case 'v':case 'O':case 'V':case 'Z':return F_ZONE;
  }
  return 0;
}
function calendarSlot(cal){
  switch(cal){
    case CAL_BUDDHIST:return 1;
    case CAL_CHINESE:return 2;
    case CAL_COPTIC:return 3;
    case CAL_DANGI:return 4;
    case CAL_ETHIOAA:case CAL_ETHIOPIC:return 5;
    case CAL_HEBREW:return 6;
    case CAL_INDIAN:return 7;
    case CAL_ISLAMIC_CIVIL:case CAL_ISLAMIC_TBLA:case CAL_ISLAMIC_UMALQURA:return 8;
    case CAL_JAPANESE:return 9;
    case CAL_PERSIAN:return 10;
    case CAL_ROC:return 11;
  }
  return 0;
}
const profiles=create(null);
function makeProfile(locale,cal){
  const key=locale+' '+cal;
  let profile=profiles[key];
  if(profile===undefined)profile=profiles[key]=loadProfile(locale,cal);
  return profile;
}
function loadProfile(locale,cal){
  const ids=cldrRecord('dtskel','L:',locale);
  let id=ids[calendarSlot(cal)];
  if(id<0)id=ids[0];
  const p=data('dtskel','P:'+id);
  return {
    styles:p.s,numbers:p.n,
    set:data('dtskel','S:'+p.set),
    names:p.names===null?null:data('dtskel','N:'+p.names),
    periods:makePeriods(locale),
    matches:create(null),
  };
}
function profileMonth(profile,index,width){
  const names=profile.names;
  if(names===null)return '';
  const row=names.m[width];
  return index<row.length?row[index]:'';
}
function profileEra(profile,era,width){
  const names=profile.names;
  if(names===null)return '';
  for(let i=0;i<names.e.length;i++)if(names.e[i][0]===era)return names.e[i][1+width];
  return '';
}

// Flexible day periods (intl_day_period.silk).
function makePeriods(locale){
  const language=cldrLookup('dtperiod','R:',locale);
  return {
    rules:language===undefined?null:data('dtperiod','R:'+language),
    names:cldrRecord('dtperiod','N:',locale),
  };
}
function periodOf(periods,hour,exact){
  const rules=periods.rules;
  if(rules===null)return -1;
  let found=-1;
  for(let n=0;n<rules.length;n++){
    const r=rules[n],from=r[1],before=r[2];
    if(r[3]===1){if(exact&&hour===from)return r[0]}
    else if((from<before&&hour>=from&&hour<before)||(from>=before&&(hour>=from||hour<before)))found=r[0];
  }
  return found;
}
// The name of the period of hour at width 0 abbreviated, 1 wide, 2 narrow.
function periodName(periods,hour,exact,width){
  const period=periodOf(periods,hour,exact);
  if(period===-1)return '';
  let name=periods.names[width][period];
  if(name===null)name=periods.names[0][period];
  return name===null?'':name;
}

// Skeleton matching, like ICU's DateTimePatternGenerator.
function newRequest(){return {letters:['','','','','','','','','','','','',''],counts:[0,0,0,0,0,0,0,0,0,0,0,0,0]}}
function requestAdd(r,letter,count){const f=fieldKind(letter);r.letters[f]=letter;r.counts[f]=count}
function requestEmpty(r){for(let f=1;f<13;f++)if(r.counts[f]!==0)return false;return true}
function textual(field,count){return field!==F_MONTH||count>=3}
function distance(candidate,request){
  const seen=[0,0,0,0,0,0,0,0,0,0,0,0,0];
  let at=0,total=0;
  while(at<candidate.length){
    const letter=candidate[at];
    let end=at;
    while(end<candidate.length&&candidate[end]===letter)end++;
    const field=fieldKind(letter);
    if(field===0||request.counts[field]===0)return NO_MATCH;
    const count=end-at,wanted=request.counts[field];
    seen[field]=count;
    if(field===F_ZONE){if(letter!==request.letters[field])total++}
    else{
      if(textual(field,count)!==textual(field,wanted))total+=4096;
      total+=count>wanted?count-wanted:wanted-count;
    }
    at=end;
  }
  for(let f=1;f<13;f++)if(request.counts[f]!==0&&seen[f]===0)return NO_MATCH;
  return total;
}
function fieldWidth(field,patternCount,wanted){
  if(field===F_WEEKDAY||field===F_ERA||field===F_PERIOD)return wanted;
  if(field===F_MONTH&&(patternCount>=3)!==(wanted>=3))return patternCount;
  if(field===F_MONTH&&wanted>=3)return wanted;
  if(wanted===2)return 2;
  return patternCount;
}
function repeat(letter,count){let s='';for(let i=0;i<count;i++)s+=letter;return s}
function adjustPattern(pattern,request,hourLetter){
  let out='',at=0;
  while(at<pattern.length){
    const letter=pattern[at];
    if(letter==="'"){
      out+=letter;at++;
      while(at<pattern.length&&pattern[at]!=="'"){out+=pattern[at];at++}
      if(at<pattern.length){out+="'";at++}
      continue;
    }
    const field=fieldKind(letter);
    if(field===0||field===F_AMPM){out+=letter;at++;continue}
    let end=at;
    while(end<pattern.length&&pattern[end]===letter)end++;
    const count=end-at;
    if(request.counts[field]===0)out+=repeat(letter,count);
    else if(field===F_ZONE)out+=repeat(request.letters[field],request.counts[field]);
    else if(field===F_HOUR12||field===F_HOUR24)out+=repeat(hourLetter,fieldWidth(field,count,request.counts[field]));
    else out+=repeat(letter,fieldWidth(field,count,request.counts[field]));
    at=end;
  }
  return out;
}
function findPattern(profile,request,hourLetter){
  const set=profile.set;
  let best=NO_MATCH,chosen;
  for(let i=0;i<set.length;i++){
    const score=distance(set[i][0],request);
    if(score<best){best=score;chosen=set[i][1]}
  }
  if(best===NO_MATCH)return undefined;
  return adjustPattern(chosen,request,hourLetter);
}
function addFraction(pattern,digits){
  let out='',quoted=false,added=false;
  for(let at=0;at<pattern.length;){
    const letter=pattern[at];
    out+=letter;at++;
    if(letter==="'"){quoted=!quoted;continue}
    if(!quoted&&!added&&letter==='s'&&(at===pattern.length||pattern[at]!=='s')){out+=repeat('S',digits);added=true}
  }
  return out;
}

// The date-time glue patterns (intl_datetime_glue.silk).
function gluePattern(locale,style){return cldrRecord('dtglue','',locale)[style]}

// ---------------------------------------------------------------------------
// Time zones.

function zoneIndex(name){return native('tzZone',name)}
function zoneOffset(zone,sec){return native('tzOffset',zone,sec)}
// Daylight saving time: an offset above the zone's lowest offset of the
// surrounding year.
const HALF_YEAR=15724800;
function isDaylight(zone,sec){
  if(zone<0)return false;
  const now=zoneOffset(zone,sec);
  return now>zoneOffset(zone,sec-HALF_YEAR)||now>zoneOffset(zone,sec+HALF_YEAR);
}
function daylightNear(zone,sec,range){
  const previous=native('tzPrev',zone,sec+1);
  if(previous===previous&&sec-previous<range&&isDaylight(zone,previous-1))return true;
  const next=native('tzNext',zone,sec);
  if(next===next&&next-sec<range&&isDaylight(zone,next))return true;
  return false;
}
// The minutes of an offset zone (+hh:mm, ±hhmm or ±hh).
function offsetMinutes(zone){
  if(zone.length<3||(zone[0]!=='+'&&zone[0]!=='-'))return 0;
  const h=(zone.charCodeAt(1)-48)*10+zone.charCodeAt(2)-48;
  let m=0;
  if(zone.length===6&&zone[3]===':')m=(zone.charCodeAt(4)-48)*10+zone.charCodeAt(5)-48;
  else if(zone.length===5)m=(zone.charCodeAt(3)-48)*10+zone.charCodeAt(4)-48;
  else if(zone.length!==3)return 0;
  return (zone[0]==='-'?-1:1)*(h*60+m);
}
function zoneValid(text){
  const n=text.length;
  if(n===0)return false;
  if(text[0]==='+'||text[0]==='-'){
    if(n!==3&&n!==5&&n!==6)return false;
    const a=text.charCodeAt(1),b=text.charCodeAt(2);
    if(!digitCode(a)||!digitCode(b)||a>50||(a===50&&b>51))return false;
    if(n===3)return true;
    let p=3;
    if(n===6){if(text[3]!==':')return false;p=4}
    return digitCode(text.charCodeAt(p))&&digitCode(text.charCodeAt(p+1))&&text.charCodeAt(p)<=53;
  }
  const l=lower(text);
  if(l==='utc'||l==='gmt')return true;
  let slash=false;
  for(let i=0;i<n;i++){
    const c=text.charCodeAt(i);
    if(c===47)slash=true;
    else if(!digitCode(c)&&!letterCode(c)&&c!==95&&c!==45&&c!==43)return false;
  }
  return slash;
}
// The resolved timeZone: a named zone in its database spelling (links keep
// their own name), an offset as ±hh:mm.
function normalizeZone(text){
  if(text[0]!=='+'&&text[0]!=='-'){
    const named=native('tzFind',text);
    return named===undefined?text:named;
  }
  let out=text[0]+text[1]+text[2]+':';
  if(text.length===5)out+=text[3]+text[4];
  else if(text.length===6)out+=text[4]+text[5];
  else out+='00';
  if(out==='-00:00')out='+00:00';
  return out;
}
let hostZone;
function defaultTimeZone(){
  if(hostZone===undefined){
    const minutesEast=-apply(Dt.prototype.getTimezoneOffset,new Dt(dateNow()),[]);
    hostZone=native('tzLocal',minutesEast);
    if(hostZone===undefined||hostZone==='')hostZone='UTC';
  }
  return hostZone;
}

// CLDR time zone names (intl_zone_name.silk).
const ZN_SHORT=0,ZN_LONG=1,ZN_SHORT_OFFSET=2,ZN_LONG_OFFSET=3,ZN_SHORT_GENERIC=4,ZN_LONG_GENERIC=5;
const DST_RANGE=15897600;
// The name of bit from a [mask, names...] entry, or ''.
function maskName(entry,bit){
  const mask=entry[0];
  if(!((mask>>bit)&1))return '';
  let index=1;
  for(let b=0;b<bit;b++)if((mask>>b)&1)index++;
  return entry[index];
}
// The entry of key in a locale chain: section 'm' metazones, 'z' zones,
// 't' countries. An empty entry hides the parents'.
function chainFind(chain,section,key){
  for(let i=0;i<chain.length;i++){
    const v=own(chain[i][section],''+key);
    if(v===undefined)continue;
    if(v===0||v===''||(typeof v==='object'&&v[0]===0))return undefined;
    return v;
  }
  return undefined;
}
function substitute(pattern,first,second){
  let out='';
  for(let at=0;at<pattern.length;){
    if(at+2<pattern.length&&pattern[at]==='{'&&pattern[at+2]==='}'&&(pattern[at+1]==='0'||pattern[at+1]==='1')){
      out+=pattern[at+1]==='0'?first:second;at+=3;
    }else out+=pattern[at++];
  }
  return out;
}
let zoneCountries;
function goldenZone(metazone,region){
  const list=data('dtzone','G:'+metazone);
  if(list===null||list.length===0)return -1;
  for(let n=1;n<list.length;n++)if(list[n][0]===region)return list[n][1];
  return list[0][1];
}
function defaultCity(cid){
  const name=data('dtzone','C:'+cid)[0];
  if(name.slice(0,4)==='Etc/'||name.slice(0,7)==='SystemV/')return '';
  const slash=name.lastIndexOf('/');
  if(slash===-1||slash===name.length-1)return '';
  let out='';
  for(let i=slash+1;i<name.length;i++)out+=name[i]==='_'?' ':name[i];
  return out;
}
function loadZoneNames(locale,region,timeZone){
  const tag=cldrLookup('dtzone','L:',locale);
  const record=data('dtzone','L:'+(tag===undefined?'und':tag));
  const names={formats:record.f,named:false,zone:-1};
  let cid=data('dtzone','Z:'+lower(timeZone));
  if(cid===null)cid=timeZone==='+00:00'||timeZone==='-00:00'?data('dtzone','greenwich'):-1;
  if(cid<0)return names;
  const chain=[];
  for(let r=record;r!==null;r=r.p===null?null:data('dtzone','L:'+r.p))push(chain,r);
  if(zoneCountries===undefined)zoneCountries=data('dtzone','countries');
  const zone=data('dtzone','C:'+cid);
  const country=zone[1],primary=zone[2]===1;
  const mine=chainFind(chain,'z',cid);
  names.own=mine===undefined?[0]:[mine[0]&63];
  if(mine!==undefined)for(let bit=0;bit<6;bit++)if((mine[0]>>bit)&1)push(names.own,maskName(mine,bit));
  let city=mine===undefined?'':maskName(mine,6);
  if(city==='')city=defaultCity(cid);
  let countryName='';
  if(country!==-1){
    const found=chainFind(chain,'t',country);
    countryName=found!==undefined?found:zoneCountries[country];
  }
  let location='';
  if(country!==-1){
    if(primary)location=substitute(names.formats[2],countryName,'');
    else if(city.length>0)location=substitute(names.formats[2],city,'');
  }
  names.location=location;
  names.country=countryName;
  names.city=city;
  names.uses=[];
  const uses=zone[3];
  if(uses!==null){
    for(let n=0;n<uses.length;n++){
      const metazone=uses[n][0];
      const golden=goldenZone(metazone,region);
      let goldenId=-1;
      if(golden!==cid&&golden!==-1){
        const found=zoneIndex(data('dtzone','C:'+golden)[0]);
        if(found>=0)goldenId=found;
      }
      const flags=country!==-1&&goldenZone(metazone,zoneCountries[country])===cid?1:0;
      const entry=chainFind(chain,'m',metazone);
      push(names.uses,{from:uses[n][1],before:uses[n][2],golden:goldenId,flags,names:entry===undefined?[0]:entry});
    }
  }
  names.zone=zoneIndex(timeZone);
  names.named=true;
  return names;
}
function zoneUse(names,minute){
  for(let i=0;i<names.uses.length;i++){
    const u=names.uses[i];
    if(minute>=u.from&&minute<u.before)return u;
  }
  return undefined;
}
function two(value,width){return (width>=2||value>=10?Str.fromCharCode(48+floor(value/10)%10):'')+Str.fromCharCode(48+value%10)}
function gmtName(names,offset,short){
  const gmtFormat=names.formats[0],hourFormat=names.formats[1];
  const magnitude=abs(offset);
  const hours=floor(magnitude/3600),minutes=floor(magnitude/60)%60,seconds=magnitude%60;
  const split=hourFormat.indexOf(';');
  let pattern=split===-1?hourFormat:hourFormat.slice(0,split);
  if(offset<0&&split!==-1)pattern=hourFormat.slice(split+1);
  let minuteAt=pattern.indexOf('m');
  if(minuteAt===-1)minuteAt=pattern.length;
  let hourEnd=0;
  for(let i=0;i<minuteAt;i++)if(pattern[i]==='H')hourEnd=i+1;
  const withMinutes=!short||minutes!==0||seconds!==0;
  let body='';
  for(let at=0;at<pattern.length;){
    if(!withMinutes&&at>=hourEnd)break;
    const c=pattern[at];
    if(c==='H'){
      while(at<pattern.length&&pattern[at]==='H')at++;
      body+=two(hours,short?1:2);
    }else if(c==='m'){
      while(at<pattern.length&&pattern[at]==='m')at++;
      body+=two(minutes,2);
      if(seconds!==0)body+=pattern.slice(hourEnd,minuteAt)+two(seconds,2);
    }else{body+=c;at++}
  }
  return substitute(gmtFormat,body,'');
}
// The name of kind at UTC second sec, offset seconds from UTC, ASCII digits.
function zoneName(names,kind,sec,offset){
  const short=kind===ZN_SHORT||kind===ZN_SHORT_OFFSET||kind===ZN_SHORT_GENERIC;
  if(names.named&&kind!==ZN_SHORT_OFFSET&&kind!==ZN_LONG_OFFSET){
    const daylight=isDaylight(names.zone,sec);
    const use=zoneUse(names,floor(sec/60));
    if(kind===ZN_SHORT||kind===ZN_LONG){
      let bit=daylight?2:1;
      if(short)bit+=3;
      let name=maskName(names.own,bit);
      if(name===''&&use!==undefined)name=maskName(use.names,bit);
      if(name!=='')return name;
    }else{
      const generic=short?3:0;
      const mine=maskName(names.own,generic);
      if(mine!=='')return mine;
      if(use!==undefined){
        if(!daylight&&!daylightNear(names.zone,sec,DST_RANGE)){
          let standard=maskName(names.own,generic+1);
          if(standard==='')standard=maskName(use.names,generic+1);
          if(standard!==''&&lower(standard)!==lower(maskName(use.names,generic)))return standard;
        }
        const name=maskName(use.names,generic);
        if(name!==''){
          const golden=use.golden;
          if(golden!==-1&&(zoneOffset(golden,sec)!==offset||isDaylight(golden,sec)!==daylight)){
            const location=use.flags===0?names.city:names.country;
            return substitute(names.formats[3],location,name);
          }
          return name;
        }
      }
      if(names.location!=='')return names.location;
    }
  }
  return gmtName(names,offset,short);
}

// ---------------------------------------------------------------------------
// Rendering (js_intl_datetimeformat_render*.silk).

// Output: text and parts {type, offset, length}; adjacent literals merge.
// parts is a null-prototype list: appending never reaches Object.prototype.
function newOutput(){const parts=create(null);parts.length=0;return {text:'',parts}}
function addPart(parts,part){parts[parts.length]=part;parts.length++}
function outEmit(out,type,text){
  addPart(out.parts,{type,offset:out.text.length,length:text.length});
  out.text+=text;
}
function outLiteral(out,text){
  const n=out.parts.length;
  if(n>0){
    const last=out.parts[n-1];
    if(last.type==='literal'&&last.offset+last.length===out.text.length){
      out.text+=text;last.length+=text.length;return;
    }
  }
  outEmit(out,'literal',text);
}
function digits(value,width,ns){
  if(ns==='latn'&&value>=0){
    let s=''+value;
    while(s.length<width)s='0'+s;
    return s;
  }
  let s='';
  const neg=value<0;
  let m=neg?-value:value;
  do{s=digit(ns,m%10)+s;m=floor(m/10)}while(m>0);
  const count=(''+(neg?-value:value)).length;
  let pad='';
  for(let p=width-count-(neg?1:0);p>0;p--)pad+=digit(ns,0);
  return (neg?'-':'')+pad+s;
}
function outNumber(out,type,value,width,ns){outEmit(out,type,digits(value,width,ns))}
function hebrewNumeral(value){
  let n=value%1000;
  const letters=[];
  while(n>=400){push(letters,1514);n-=400}
  if(n>=100){push(letters,[0,1511,1512,1513][floor(n/100)]);n%=100}
  if(n===15||n===16){push(letters,1496);push(letters,1487+n-9);n=0}
  if(n>=10){push(letters,[0,1497,1499,1500,1502,1504,1505,1506,1508,1510][floor(n/10)]);n%=10}
  if(n>0)push(letters,1487+n);
  let out='';
  for(let at=0;at<letters.length;at++){
    if(letters.length===1)out+=fromCodePoint(letters[at])+'׳';
    else{if(at===letters.length-1)out+='״';out+=fromCodePoint(letters[at])}
  }
  return out;
}
function haniday(value){
  const d=[0,19968,20108,19977,22235,20116,20845,19971,20843,20061];
  const c=fromCodePoint;
  if(value<=10)return c(21021)+(value===10?c(21313):c(d[value]));
  if(value<20)return c(21313)+c(d[value-10]);
  if(value===20)return c(20108)+c(21313);
  if(value<30)return c(24319)+c(d[value-20]);
  return c(19977)+c(21313);
}
function romanNumeral(value){
  const values=[1000,900,500,400,100,90,50,40,10,9,5,4,1];
  const names=['m','cm','d','cd','c','xc','l','xl','x','ix','v','iv','i'];
  let n=value,at=0,out='';
  while(n>0&&at<13){if(n>=values[at]){out+=names[at];n-=values[at]}else at++}
  return out;
}
function outNumeral(out,type,value,width,system){
  if(system!=='hebr'&&system!=='hanidays'&&system!=='jpanyear'&&system!=='romanlow'){outNumber(out,type,value,width,system);return}
  let text=''+value;
  if(value>0){
    if(system==='hebr')text=hebrewNumeral(value);
    else if(system==='hanidays'&&value<=30)text=haniday(value);
    else if(system==='jpanyear'&&value===1)text=fromCodePoint(20803);
    else if(system==='romanlow'&&value<4000)text=romanNumeral(value);
  }
  outEmit(out,type,text);
}
function outLeapSuffix(out){
  out.text+='L';
  const n=out.parts.length;
  if(n>0)out.parts[n-1].length++;
}
function outSuppressSpace(out){
  const n=out.text.length;
  if(n===0)return;
  const c=out.text[n-1];
  if(c!==' '&&c!==' ')return;
  out.text=out.text.slice(0,n-1);
  const count=out.parts.length;
  if(count>0){
    const last=out.parts[count-1];
    if(last.offset+last.length===n)out.parts.length=count-1;
  }
}
function outMerge(out,other){
  const base=out.text.length;
  out.text+=other.text;
  for(let i=0;i<other.parts.length;i++){
    const p=other.parts[i];
    const part={type:p.type,offset:p.offset+base,length:p.length};
    const n=out.parts.length;
    if(n>0&&part.type==='literal'){
      const last=out.parts[n-1];
      if(last.type==='literal'&&last.offset+last.length===part.offset){last.length+=part.length;continue}
    }
    addPart(out.parts,part);
  }
}
function isPatternLetter(c){const x=c.charCodeAt(0)|32;return x>=97&&x<=122}
// A quoted literal from start; returns the index after it.
function outQuoted(out,pattern,start){
  let at=start+1;
  if(at<pattern.length&&pattern[at]==="'"){outLiteral(out,"'");return at+1}
  const begin=at;
  while(at<pattern.length&&pattern[at]!=="'")at++;
  outLiteral(out,pattern.slice(begin,at));
  if(at<pattern.length)at++;
  return at;
}
function outZone(out,ctx,fields,kind,ns){
  const text=zoneName(ctx.names,kind,fields.utcSec,fields.offset);
  let s='';
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);s+=digitCode(c)?digit(ns,c-48):text[i]}
  outEmit(out,'timeZoneName',s);
}
function isLunar(cal){return cal===CAL_CHINESE||cal===CAL_DANGI}
// CLDR month index of an ordinal calendar month (Hebrew Adar II is 13).
function cldrMonth(cal,year,month){
  if(isLunar(cal)){const code=monthCode(cal,year,month);return {index:code.code-1,leap:code.leap}}
  if(cal===CAL_HEBREW){
    if(!hebrewLeap(year))return {index:month<=5?month-1:month,leap:false};
    if(month===7)return {index:13,leap:false};
  }
  return {index:month-1,leap:false};
}
function monthName(ctx,cal,gregorianMonth,year,month,width){
  const profile=ctx.profile,locale=ctx.data;
  if(profile.names===null){
    if(width===3)return locale.monthShort[gregorianMonth];
    if(width===5)return locale.monthNarrow[gregorianMonth];
    return locale.monthLong[gregorianMonth];
  }
  const at=cldrMonth(cal,year,month);
  return profileMonth(profile,at.index,width===3?0:width===5?2:1);
}
// style: 0 wide, 1 abbreviated, 2 narrow.
function eraName(ctx,cal,era,style){
  if(era===ERA_UNKNOWN||isLunar(cal))return '';
  const name=profileEra(ctx.profile,era,style===0?1:style===2?2:0);
  if(name!=='')return name;
  if(era!==ERA_BCE&&era!==ERA_CE)return '';
  return ctx.data.era[style*2+(era===ERA_BCE?0:1)];
}
function displayHour(hour,cycle){
  if(cycle===0)return hour%12;
  if(cycle===1)return hour%12===0?12:hour%12;
  if(cycle===3)return hour===0?24:hour;
  return hour;
}
function weekdayName(locale,weekday,width){
  return width===0?locale.weekdayNarrow[weekday]:width===1?locale.weekdayShort[weekday]:locale.weekdayLong[weekday];
}
function startsWith(s,prefix){return s.slice(0,prefix.length)===prefix}
function componentDate(out,s,ctx,fields){
  const cal=s.calendar,date=isoToCalendar(cal,fields.year,fields.month+1,fields.day);
  const era=eraAndYear(cal,fields.year,fields.month+1,fields.day,date.year);
  const lunar=isLunar(cal);
  let related=fields.year,month=date.month,leap=false;
  if(lunar){
    related=relatedYear(cal,fields.year,fields.month+1,fields.day);
    const code=monthCode(cal,date.year,date.month);
    month=code.code;leap=code.leap;
  }
  const localeName=ctx.locale;
  if(s.weekday!==3){
    outEmit(out,'weekday',weekdayName(ctx.data,fields.weekday,s.weekday));
    if(s.month!==5||s.day!==2||s.year!==2)outLiteral(out,', ');
  }
  const slashed=startsWith(localeName,'en')&&s.month!==5&&s.month!==4&&s.month!==3;
  if(s.month!==5){
    const width=s.month===4?4:s.month===3?3:s.month===2?5:1;
    if(width>=3)outEmit(out,'month',monthName(ctx,cal,fields.month,date.year,date.month,width));
    else{outNumber(out,'month',month,s.month===0?2:0,s.numberingSystem);if(lunar&&leap)outLeapSuffix(out)}
    if(s.day!==2||s.year!==2)outLiteral(out,slashed?'/':' ');
  }
  if(s.day!==2){
    outNumber(out,'day',date.day,s.day===0?2:0,s.numberingSystem);
    if(s.year!==2)outLiteral(out,slashed?'/':', ');
  }
  if(s.year!==2){
    if(!lunar){
      let year=era.year;
      if(s.year===0)year%=100;
      outNumber(out,'year',year,s.year===0?2:0,s.numberingSystem);
      if(s.era!==3){
        const name=eraName(ctx,cal,era.era,2-s.era);
        if(name!==''){outLiteral(out,' ');outEmit(out,'era',name)}
      }
    }else if(startsWith(localeName,'zh')){
      outEmit(out,'yearName',related===2019?'己亥':'Year');
      outLiteral(out,'年');
    }else{
      outNumber(out,'relatedYear',related,0,s.numberingSystem);
      outEmit(out,'yearName','Year');
    }
  }
}
function periodWidth(option){return option===0?2:option===2?1:0}
function componentTime(out,s,ctx,fields){
  const hasHour=s.hour!==2,hasMinute=s.minute!==2,hasSecond=s.second!==2;
  const hasPeriod=s.dayPeriod!==3,twelve=s.hourCycle===0||s.hourCycle===1;
  const hourWidth=s.hour===0||((s.hourCycle===2||s.hourCycle===3)&&(hasMinute||hasSecond))?2:0;
  const minuteWidth=(hasMinute&&(hasHour||hasSecond))||s.minute===0?2:0;
  const secondWidth=(hasSecond&&hasMinute)||s.second===0?2:0;
  let count=0;
  if(hasHour){outNumber(out,'hour',displayHour(fields.hour,s.hourCycle),hourWidth,s.numberingSystem);count++}
  if(hasMinute){if(count>0)outLiteral(out,':');outNumber(out,'minute',fields.minute,minuteWidth,s.numberingSystem);count++}
  if(hasSecond){
    if(count>0)outLiteral(out,':');
    outNumber(out,'second',fields.second,secondWidth,s.numberingSystem);count++;
    if(s.hasFractionalSecondDigits&&s.fractionalSecondDigits>0){
      outLiteral(out,s.numberingSystem==='arab'?'٫':'.');
      let fraction=fields.ms;
      if(s.fractionalSecondDigits===1)fraction=floor(fraction/100);
      else if(s.fractionalSecondDigits===2)fraction=floor(fraction/10);
      outNumber(out,'fractionalSecond',fraction,s.fractionalSecondDigits,s.numberingSystem);
    }
  }
  if(hasPeriod||(hasHour&&twelve)){
    if(count>0)outLiteral(out,ctx.locale==='en-US'?' ':' ');
    let name=ctx.data.ampm[fields.hour<12?0:1];
    if(hasPeriod){
      const flexible=periodName(ctx.profile.periods,fields.hour,fields.minute===0||!hasMinute,periodWidth(s.dayPeriod));
      if(flexible.length>0)name=flexible;
    }
    outEmit(out,'dayPeriod',name);
  }
  if(s.timeZoneName!==6){
    if(count>0||(hasHour&&twelve)||hasPeriod)outLiteral(out,' ');
    outZone(out,ctx,fields,s.timeZoneName,s.numberingSystem);
  }
}
function widthCount(width){return width===0?5:width===1?3:4}
const ZONE_LETTERS=['z','z','O','O','v','v'],ZONE_COUNTS=[1,4,1,4,1,4];
function makeRequest(s,date,time){
  const r=newRequest();
  if(date){
    if(s.weekday!==3)requestAdd(r,'E',widthCount(s.weekday));
    if(s.era!==3)requestAdd(r,'G',widthCount(s.era));
    if(s.year!==2)requestAdd(r,'y',s.year===0?2:1);
    if(s.month!==5)requestAdd(r,'M',s.month===0?2:s.month===2?5:s.month===3?3:s.month===4?4:1);
    if(s.day!==2)requestAdd(r,'d',s.day===0?2:1);
  }
  if(time){
    const twelve=s.hourCycle===0||s.hourCycle===1;
    if(s.hour!==2)requestAdd(r,twelve?'h':'H',s.hour===0?2:1);
    if(s.minute!==2)requestAdd(r,'m',s.minute===0?2:1);
    if(s.second!==2)requestAdd(r,'s',s.second===0?2:1);
    if(s.dayPeriod!==3&&s.hour!==2&&twelve)requestAdd(r,'B',widthCount(s.dayPeriod));
    if(s.timeZoneName!==6)requestAdd(r,ZONE_LETTERS[s.timeZoneName],ZONE_COUNTS[s.timeZoneName]);
  }
  return r;
}
function hourLetter(cycle){return cycle===0?'K':cycle===1?'h':cycle===3?'k':'H'}
function matchedPattern(profile,s,r){
  if(requestEmpty(r))return undefined;
  // Matching depends only on the request: keep each result per profile.
  let key=hourLetter(s.hourCycle)+(s.hasFractionalSecondDigits?s.fractionalSecondDigits:0);
  for(let f=1;f<13;f++)key+=r.letters[f]+r.counts[f];
  const cached=profile.matches[key];
  if(cached!==undefined)return cached===null?undefined:cached;
  const found=matchedUncached(profile,s,r);
  profile.matches[key]=found===undefined?null:found;
  return found;
}
function matchedUncached(profile,s,r){
  const found=findPattern(profile,r,hourLetter(s.hourCycle));
  if(found===undefined)return undefined;
  if(s.hasFractionalSecondDigits&&s.fractionalSecondDigits>0&&r.counts[F_SECOND]!==0)return addFraction(found,s.fractionalSecondDigits);
  return found;
}
// The numbering system of field letter under a CLDR override such as
// `hebr` or `d=hanidays`.
function patternSystem(numbers,letter,fallback){
  if(numbers===null||numbers.length===0)return fallback;
  let name=numbers;
  if(numbers.length>2&&numbers[1]==='='){
    if(numbers[0]!==letter)return fallback;
    name=numbers.slice(2);
  }
  return contains(NUMBERING_SYSTEMS,name)?name:fallback;
}
function shows(pattern,letter){
  let quoted=false;
  for(let at=0;at<pattern.length;at++){
    if(pattern[at]==="'")quoted=!quoted;
    else if(!quoted&&pattern[at]===letter)return true;
  }
  return false;
}
function renderPattern(out,pattern,s,ctx,numbers,fields){
  const cal=s.calendar,profile=ctx.profile,locale=ctx.data;
  const date=isoToCalendar(cal,fields.year,fields.month+1,fields.day);
  const era=eraAndYear(cal,fields.year,fields.month+1,fields.day,date.year);
  const lunar=isLunar(cal);
  let year=era.year,month=date.month,leap=false;
  if(lunar){
    year=relatedYear(cal,fields.year,fields.month+1,fields.day);
    const code=monthCode(cal,date.year,date.month);
    month=code.code;leap=code.leap;
  }
  let at=0;
  while(at<pattern.length){
    const c=pattern[at];
    if(c==="'"){at=outQuoted(out,pattern,at);continue}
    if(!isPatternLetter(c)){outLiteral(out,c);at++;continue}
    const start=at;
    while(at<pattern.length&&pattern[at]===c)at++;
    const width=at-start,numericWidth=width===2?2:0;
    let field=c;
    if(c==='K'||c==='H'||c==='k')field='h';
    if(c==='b'||c==='B')field='a';
    if(c==='Z'||c==='v'||c==='V'||c==='O')field='z';
    if(c==='L')field='M';
    if(c==='c'||c==='e')field='E';
    switch(field){
      case 'y':{
        let yr=year;
        if(lunar)yr=floorMod(year-4,60)+1;
        if(width===2)yr%=100;
        outNumeral(out,'year',yr,numericWidth,patternSystem(numbers,'y',s.numberingSystem));
        break;
      }
      case 'r':outNumber(out,'relatedYear',year,0,s.numberingSystem);break;
      case 'U':
        if(lunar&&profile.names!==null)outEmit(out,'yearName',profile.names.cyc[floorMod(year-4,60)]);
        else outNumber(out,'year',year,0,s.numberingSystem);
        break;
      case 'M':
        if(width<=2){
          outNumeral(out,'month',month,numericWidth,patternSystem(numbers,'M',s.numberingSystem));
          if(lunar&&leap)outLeapSuffix(out);
        }else{
          const name=monthName(ctx,cal,fields.month,date.year,date.month,width);
          if(lunar&&leap&&profile.names!==null){
            const slot=width===3?0:width===5?2:1;
            outEmit(out,'month',substitute(profile.names.leap[slot],name,''));
          }else outEmit(out,'month',name);
        }
        break;
      case 'd':outNumeral(out,'day',date.day,numericWidth,patternSystem(numbers,'d',s.numberingSystem));break;
      case 'E':outEmit(out,'weekday',width<=3?locale.weekdayShort[fields.weekday]:width===4?locale.weekdayLong[fields.weekday]:locale.weekdayNarrow[fields.weekday]);break;
      case 'G':{
        const name=eraName(ctx,cal,era.era,width<=3?1:width===4?0:2);
        if(name!=='')outEmit(out,'era',name);
        break;
      }
      case 'h':outNumber(out,'hour',displayHour(fields.hour,s.hourCycle),numericWidth,s.numberingSystem);break;
      case 'm':outNumber(out,'minute',fields.minute,numericWidth,s.numberingSystem);break;
      case 's':outNumber(out,'second',fields.second,numericWidth,s.numberingSystem);break;
      case 'S':{
        outLiteral(out,s.numberingSystem==='arab'?'٫':'.');
        let fraction=fields.ms;
        if(width===1)fraction=floor(fraction/100);else if(width===2)fraction=floor(fraction/10);
        outNumber(out,'fractionalSecond',fraction,width,s.numberingSystem);
        break;
      }
      case 'a':
        if(s.hourCycle===0||s.hourCycle===1){
          let name=locale.ampm[fields.hour<12?0:1];
          if(c==='B'){
            const flexible=periodName(profile.periods,fields.hour,fields.minute===0||!shows(pattern,'m'),width===4?1:width===5?2:0);
            if(flexible.length>0)name=flexible;
          }
          outEmit(out,'dayPeriod',name);
        }else outSuppressSpace(out);
        break;
      case 'z':{
        let kind=ZN_SHORT;
        if(c==='O'||c==='Z')kind=ZN_SHORT_OFFSET;else if(c==='v'||c==='V')kind=ZN_SHORT_GENERIC;
        if(width>=4)kind++;
        outZone(out,ctx,fields,kind,s.numberingSystem);
        break;
      }
      default:outLiteral(out,pattern.slice(start,at));
    }
  }
}
function renderCombined(out,pattern,date,time){
  let at=0;
  while(at<pattern.length){
    if(pattern[at]==="'"){at=outQuoted(out,pattern,at);continue}
    if(pattern.length-at>=3&&pattern[at]==='{'&&(pattern[at+1]==='0'||pattern[at+1]==='1')&&pattern[at+2]==='}'){
      outMerge(out,pattern[at+1]==='0'?time:date);at+=3;continue;
    }
    outLiteral(out,pattern[at]);at++;
  }
}
function expandStyles(f){
  const s=copyFields(f);
  if(s.dateStyle!==4){
    s.weekday=s.dateStyle===0?2:3;
    s.year=s.dateStyle===3?0:1;
    s.month=s.dateStyle===2?3:s.dateStyle===3?1:4;
    s.day=1;
  }
  if(s.timeStyle!==4){
    s.hour=1;s.minute=1;s.second=s.timeStyle===3?2:1;
    s.timeZoneName=s.timeStyle===0?1:s.timeStyle===1?0:6;
  }
  return s;
}
// The wall clock fields of epoch milliseconds ms in a zone.
function extractFields(ms,zone,zoneId){
  const seconds=floor(ms/1000),fraction=ms-seconds*1000;
  const offset=zoneId>=0?zoneOffset(zoneId,seconds):offsetMinutes(zone)*60;
  const local=seconds+offset;
  const days=floor(local/86400),daytime=local-days*86400;
  const date=civilFromDays(days);
  return {year:date.year,month:date.month-1,day:date.day,hour:floor(daytime/3600),minute:floor(daytime/60)%60,
    second:daytime%60,ms:fraction,weekday:floorMod(days+4,7),utcSec:seconds,offset};
}
function glueLength(s){
  if(s.month===4)return s.weekday!==3?0:1;
  if(s.month===3)return 2;
  return 3;
}
// The CLDR patterns for the fields s, or null when a part has no matching
// skeleton.
function skeletonPlan(ctx,s,hasDate,hasTime){
  const profile=ctx.profile;
  const plain=copyFields(s);plain.era=3;
  const whole=matchedPattern(profile,s,makeRequest(s,hasDate,true));
  if(whole!==undefined)return {plain,whole};
  if(!hasDate||(!hasTime&&s.timeZoneName===6))return null;
  const datePattern=matchedPattern(profile,s,makeRequest(s,true,false));
  if(datePattern===undefined)return null;
  let timePattern;
  if(hasTime){
    timePattern=matchedPattern(profile,s,makeRequest(s,false,true));
    if(timePattern===undefined)return null;
  }else timePattern=repeat(ZONE_LETTERS[s.timeZoneName],ZONE_COUNTS[s.timeZoneName]);
  return {plain,whole:undefined,date:datePattern,time:timePattern,glue:gluePattern(ctx.locale,glueLength(s))};
}
function skeletonComponents(out,ctx,s,fields,hasDate,hasTime){
  if(ctx.planFor!==s){ctx.plan=skeletonPlan(ctx,s,hasDate,hasTime);ctx.planFor=s}
  const plan=ctx.plan;
  if(plan===null)return false;
  if(plan.whole!==undefined){renderPattern(out,plan.whole,plan.plain,ctx,null,fields);return true}
  const dateOut=newOutput(),timeOut=newOutput();
  renderPattern(dateOut,plan.date,plan.plain,ctx,null,fields);
  renderPattern(timeOut,plan.time,plan.plain,ctx,null,fields);
  renderCombined(out,plan.glue,dateOut,timeOut);
  return true;
}
// The rendering context of a record for one zone.
function renderContext(record,zone){
  let ctx=record.contexts[zone];
  if(ctx===undefined){
    const s=record.fields;
    // Without zone names, a context depends only on locale, calendar and zone.
    const shared=zone!==record.timeZone||record.zoneNames===null;
    const key=record.locale+'\n'+s.calendar+'\n'+zone;
    if(shared){
      ctx=sharedContexts[key];
      if(ctx!==undefined){record.contexts[zone]=ctx;return ctx}
    }
    ctx={
      locale:record.locale,
      data:localeData(record.locale),
      profile:makeProfile(record.locale,s.calendar),
      names:zone===record.timeZone&&record.zoneNames!==null?record.zoneNames:{formats:zoneFormats(record.locale),named:false},
      zoneId:zone===record.timeZone?record.zoneId:zoneIndex(zone),
    };
    record.contexts[zone]=ctx;
    if(shared&&sharedCount++<512)sharedContexts[key]=ctx;
  }
  return ctx;
}
const sharedContexts=create(null);
let sharedCount=0;
function zoneFormats(locale){return cldrRecord('dtzone','L:',locale).f}
function renderOutput(record,s,zone,ms){
  const ctx=renderContext(record,zone);
  const fields=extractFields(ms,zone,ctx.zoneId);
  if(ctx.expandedFrom!==s){ctx.expanded=expandStyles(s);ctx.expandedFrom=s}
  const expanded=ctx.expanded;
  const hasDate=expanded.weekday!==3||expanded.year!==2||expanded.month!==5||expanded.day!==2;
  const hasTime=expanded.hour!==2||expanded.minute!==2||expanded.second!==2;
  const combined=s.dateStyle!==4&&s.timeStyle!==4;
  const out=newOutput();
  const profile=ctx.profile;
  if(s.dateStyle===4&&s.timeStyle===4&&(hasDate||hasTime)&&skeletonComponents(out,ctx,expanded,fields,hasDate,hasTime))return out;
  if(hasDate&&hasTime&&!combined){
    const dateOut=newOutput(),timeOut=newOutput();
    componentDate(dateOut,expanded,ctx,fields);
    componentTime(timeOut,expanded,ctx,fields);
    renderCombined(out,gluePattern(ctx.locale,glueLength(expanded)),dateOut,timeOut);
  }else if(hasDate){
    if(combined){
      const dateOut=newOutput(),timeOut=newOutput();
      renderPattern(dateOut,profile.styles[s.dateStyle],s,ctx,profile.numbers[s.dateStyle],fields);
      renderPattern(timeOut,profile.styles[4+s.timeStyle],s,ctx,null,fields);
      renderCombined(out,gluePattern(ctx.locale,s.dateStyle),dateOut,timeOut);
    }else if(s.dateStyle!==4)renderPattern(out,profile.styles[s.dateStyle],s,ctx,profile.numbers[s.dateStyle],fields);
    else componentDate(out,expanded,ctx,fields);
  }else if(hasTime){
    if(s.timeStyle!==4)renderPattern(out,profile.styles[4+s.timeStyle],s,ctx,null,fields);
    else componentTime(out,expanded,ctx,fields);
  }
  if(!hasTime&&expanded.timeZoneName!==6){
    if(hasDate)outLiteral(out,', ');
    outZone(out,ctx,fields,expanded.timeZoneName,s.numberingSystem);
  }
  if(s.dayPeriod!==3&&!hasDate&&!hasTime){
    let name=periodName(profile.periods,fields.hour,true,periodWidth(s.dayPeriod));
    if(name.length===0)name=ctx.data.ampm[fields.hour<12?0:1];
    outEmit(out,'dayPeriod',name);
  }
  return out;
}
function dtPartsArray(out){
  const result=[];
  for(let i=0;i<out.parts.length;i++){
    const p=out.parts[i];
    const entry={};
    define(entry,'type',{value:p.type,writable:true,enumerable:true,configurable:true});
    define(entry,'value',{value:out.text.slice(p.offset,p.offset+p.length),writable:true,enumerable:true,configurable:true});
    define(result,i,{value:entry,writable:true,enumerable:true,configurable:true});
  }
  return result;
}
// Compiled rendering: the patterns of one formatter and zone become a
// template that intl_native_dtrender.silk renders per date in one native
// call. Only the Gregorian and ISO calendars with decimal digits compile;
// dtCompileOutput returns null for anything else and renderOutput runs.
const DT_NAMED_SYSTEMS=['hebr','hanidays','jpanyear','romanlow','hanidec'];
function dtZero(ns){
  if(contains(DT_NAMED_SYSTEMS,ns))return -1;
  const base=DIGIT_BASE[ns];
  return base===undefined?48:base;
}
function dtNumberToken(tokens,type,source,width,ns){
  const zero=dtZero(ns);
  if(zero<0)return false;
  push(tokens,'D\u0003'+type+'\u0003'+source+'\u0003'+width+'\u0003'+zero);
  return true;
}
function dtLiteralToken(tokens,text){push(tokens,'L\u0003'+text)}
function dtCompileQuoted(tokens,pattern,start){
  let at=start+1;
  if(at<pattern.length&&pattern[at]==="'"){dtLiteralToken(tokens,"'");return at+1}
  const begin=at;
  while(at<pattern.length&&pattern[at]!=="'")at++;
  dtLiteralToken(tokens,pattern.slice(begin,at));
  if(at<pattern.length)at++;
  return at;
}
// renderPattern as tokens; false when a field needs the prelude.
function dtCompilePattern(tokens,pattern,s,ctx,numbers){
  const cal=s.calendar,locale=ctx.data,ns=s.numberingSystem;
  let at=0;
  while(at<pattern.length){
    const c=pattern[at];
    if(c==="'"){at=dtCompileQuoted(tokens,pattern,at);continue}
    if(!isPatternLetter(c)){dtLiteralToken(tokens,c);at++;continue}
    const start=at;
    while(at<pattern.length&&pattern[at]===c)at++;
    const width=at-start,numericWidth=width===2?2:0;
    switch(c){
      case 'y':
        if(!dtNumberToken(tokens,'year',width===2?'Y':'y',numericWidth,patternSystem(numbers,'y',ns)))return false;
        break;
      case 'M':case 'L':
        if(width<=2){
          if(!dtNumberToken(tokens,'month','M',numericWidth,patternSystem(numbers,'M',ns)))return false;
        }else{
          let names='N\u0003month\u0003M';
          for(let i=0;i<12;i++)names+='\u0003'+monthName(ctx,cal,i,2000,i+1,width);
          push(tokens,names);
        }
        break;
      case 'd':if(!dtNumberToken(tokens,'day','d',numericWidth,patternSystem(numbers,'d',ns)))return false;break;
      case 'E':case 'c':case 'e':{
        const list=width<=3?locale.weekdayShort:width===4?locale.weekdayLong:locale.weekdayNarrow;
        let names='N\u0003weekday\u0003E';
        for(let i=0;i<7;i++)names+='\u0003'+list[i];
        push(tokens,names);
        break;
      }
      case 'h':case 'H':case 'K':case 'k':if(!dtNumberToken(tokens,'hour','h',numericWidth,ns))return false;break;
      case 'm':if(!dtNumberToken(tokens,'minute','m',numericWidth,ns))return false;break;
      case 's':if(!dtNumberToken(tokens,'second','s',numericWidth,ns))return false;break;
      case 'S':
        dtLiteralToken(tokens,ns==='arab'?'٫':'.');
        if(!dtNumberToken(tokens,'fractionalSecond','f'+width,width,ns))return false;
        break;
      case 'a':
        if(s.hourCycle!==0&&s.hourCycle!==1)return false;
        push(tokens,'N\u0003dayPeriod\u0003a\u0003'+locale.ampm[0]+'\u0003'+locale.ampm[1]);
        break;
      case 'G':case 'r':case 'U':case 'b':case 'B':case 'z':case 'Z':case 'v':case 'V':case 'O':return false;
      default:dtLiteralToken(tokens,pattern.slice(start,at));
    }
  }
  return true;
}
function dtCompileCombined(tokens,pattern,date,time){
  let at=0;
  while(at<pattern.length){
    if(pattern[at]==="'"){at=dtCompileQuoted(tokens,pattern,at);continue}
    if(pattern.length-at>=3&&pattern[at]==='{'&&(pattern[at+1]==='0'||pattern[at+1]==='1')&&pattern[at+2]==='}'){
      const list=pattern[at+1]==='0'?time:date;
      for(let i=0;i<list.length;i++)push(tokens,list[i]);
      at+=3;continue;
    }
    dtLiteralToken(tokens,pattern[at]);at++;
  }
}
// The template of renderOutput(record, s, zone), or null.
function dtCompileOutput(ctx,s,zone){
  if(s.calendar!==CAL_GREGORY&&s.calendar!==CAL_ISO8601)return null;
  if(ctx.expandedFrom!==s){ctx.expanded=expandStyles(s);ctx.expandedFrom=s}
  const expanded=ctx.expanded;
  const hasDate=expanded.weekday!==3||expanded.year!==2||expanded.month!==5||expanded.day!==2;
  const hasTime=expanded.hour!==2||expanded.minute!==2||expanded.second!==2;
  if(!hasTime&&expanded.timeZoneName!==6)return null;
  const profile=ctx.profile,tokens=[];
  if(s.dateStyle===4&&s.timeStyle===4){
    if(!hasDate&&!hasTime)return null;
    if(ctx.planFor!==expanded){ctx.plan=skeletonPlan(ctx,expanded,hasDate,hasTime);ctx.planFor=expanded}
    const plan=ctx.plan;
    if(plan===null)return null;
    if(plan.whole!==undefined){
      if(!dtCompilePattern(tokens,plan.whole,plan.plain,ctx,null))return null;
    }else{
      const date=[],time=[];
      if(!dtCompilePattern(date,plan.date,plan.plain,ctx,null)||!dtCompilePattern(time,plan.time,plan.plain,ctx,null))return null;
      dtCompileCombined(tokens,plan.glue,date,time);
    }
  }else if(s.dateStyle!==4&&s.timeStyle!==4){
    const date=[],time=[];
    if(!dtCompilePattern(date,profile.styles[s.dateStyle],s,ctx,profile.numbers[s.dateStyle])||
      !dtCompilePattern(time,profile.styles[4+s.timeStyle],s,ctx,null))return null;
    dtCompileCombined(tokens,gluePattern(ctx.locale,s.dateStyle),date,time);
  }else if(s.dateStyle!==4){
    if(!dtCompilePattern(tokens,profile.styles[s.dateStyle],s,ctx,profile.numbers[s.dateStyle]))return null;
  }else if(!dtCompilePattern(tokens,profile.styles[4+s.timeStyle],s,ctx,null))return null;
  const fixed=ctx.zoneId>=0?0:offsetMinutes(zone)*60;
  let template=ctx.zoneId+'\u0003'+fixed+'\u0003'+s.hourCycle+'\u0003'+(s.calendar===CAL_ISO8601?1:0);
  for(let i=0;i<tokens.length;i++)template+='\u0002'+tokens[i];
  return template;
}
function renderFormat(record,s,zone,ms,wantParts){
  if(ms!==ms)throw new RangeErr('Invalid time value');
  const ctx=renderContext(record,zone);
  if(ctx.templateFor!==s){ctx.template=dtCompileOutput(ctx,s,zone);ctx.templateFor=s}
  if(ctx.template!==null){
    const result=native(wantParts?'dtRenderParts':'dtRender',ms,ctx.template);
    if(result!==undefined)return result;
  }
  const out=renderOutput(record,s,zone,ms);
  return wantParts?dtPartsArray(out):out.text;
}

// ---------------------------------------------------------------------------
// Temporal objects (js_intl_datetimeformat_temporal.silk). Until the Temporal
// prelude registers (62_temporal.js), no value is a Temporal object.

// Brand checks and slot reads from the Temporal prelude (62_temporal.js).
let dtTemporal;
function dtIsoMs(f){
  return daysFromCivil(f[0],f[1],f[2])*86400000+f[3]*3600000+f[4]*60000+f[5]*1000+f[6];
}
function temporalKind(value){
  if(!isObject(value))return 0;
  if(dtTemporal===undefined)return 2;
  const kind=dtTemporal.kind(value);
  return kind===9?2:kind;
}
function temporalFormattable(value,kind){
  const ms=kind===1||kind===8?dtTemporal.epochMs(value):dtIsoMs(dtTemporal.fields(value));
  return {ms,isTemporal:true,needsClip:kind===1||kind===8};
}
function temporalCalendar(value,kind){
  return kind===1||kind===5?'iso8601':dtTemporal.calendar(value);
}
function timeClip(ms){
  if(ms>=-8.64e15&&ms<=8.64e15)return trunc(ms)+0;
  return NaN_;
}
function toFormattable(value){
  if(value===undefined)throw new TypeErr('date argument is undefined');
  const kind=temporalKind(value);
  if(kind===0||kind===2)return {ms:toNum(value),isTemporal:false,needsClip:true};
  return temporalFormattable(value,kind);
}
function validateFormattable(value){
  const result=toFormattable(value);
  if(result.needsClip){
    result.ms=timeClip(result.ms);
    if(result.ms!==result.ms)throw new RangeErr('Invalid time value');
  }
  if(temporalKind(value)===8)result.isTemporal=false;
  return result;
}
function checkOverlap(fields,value){
  const kind=temporalKind(value);
  if(kind===0||kind===2)return;
  if(kind===8)throw new TypeErr('format() does not support Temporal.ZonedDateTime');
  let overlap=true;
  if(fields.dateStyle!==4||fields.timeStyle!==4){
    if(kind===5&&fields.timeStyle===4)overlap=false;
    if((kind===3||kind===6||kind===7)&&fields.dateStyle===4)overlap=false;
  }else{
    const time=fields.dayPeriod!==3||fields.hour!==2||fields.minute!==2||fields.second!==2||fields.hasFractionalSecondDigits;
    const dateFields=fields.weekday!==3||fields.hasYearOption||fields.hasMonthOption||fields.hasDayOption;
    if(time||dateFields){
      if(kind===5)overlap=time;
      else if(kind===3)overlap=dateFields;
      else if(kind===6)overlap=fields.hasYearOption||fields.hasMonthOption;
      else if(kind===7)overlap=fields.hasMonthOption||fields.hasDayOption;
    }
  }
  if(!overlap)throw new TypeErr('no overlap between dateTimeFormat options and Temporal object fields');
}
function isPlainKind(kind){return kind>=3&&kind<=7}
function clearNonOverlapping(kind,f){
  if(kind===3||kind===6||kind===7){f.hour=2;f.minute=2;f.second=2;f.dayPeriod=3;f.hasFractionalSecondDigits=false;f.timeStyle=4}
  if(kind===5){
    f.weekday=3;f.year=2;f.hasYearOption=false;f.month=5;f.hasMonthOption=false;
    f.day=2;f.hasDayOption=false;f.era=3;f.dateStyle=4;
  }
  if(kind===6){f.weekday=3;f.day=2;f.hasDayOption=false}
  if(kind===7){f.weekday=3;f.year=2;f.hasYearOption=false}
}
function resolveStyle(locale,f,value){
  const kind=temporalKind(value);
  if(f.dateStyle!==4&&(kind===5||kind===6||kind===7)){
    f.weekday=3;f.year=1;f.month=4;f.day=1;
    if(f.dateStyle===0)f.weekday=2;
    if(f.dateStyle===2)f.month=3;
    if(f.dateStyle===3){f.year=0;f.month=1}
    f.dateStyle=4;
  }
  if(f.timeStyle!==4&&(kind===3||kind===6||kind===7)){
    f.hour=1;f.minute=1;f.second=1;
    if(f.timeStyle===3)f.second=2;
    f.timeStyle=4;
  }
  clearNonOverlapping(kind,f);
  if(f.dateStyle===4&&f.timeStyle===4){
    const hasDate=f.weekday!==3||f.year!==2||f.month!==5||f.day!==2;
    const hasTime=f.dayPeriod!==3||f.hour!==2||f.minute!==2||f.second!==2||f.hasFractionalSecondDigits;
    if(kind===3&&!hasDate){f.year=1;f.month=1;f.day=1}
    else if(kind===6&&!hasDate){f.year=1;f.month=1}
    else if(kind===7&&!hasDate){f.month=1;f.day=1}
    else if(kind===5&&!hasTime){f.hour=1;f.minute=1;f.second=1}
    else if((kind===4||kind===1)&&!hasTime){
      if(!hasDate||(f.weekday===3&&f.dateStyle===4&&!f.hasYearOption&&!f.hasMonthOption&&!f.hasDayOption)){f.hour=1;f.minute=1;f.second=1}
      if(!hasDate){f.year=1;f.month=1;f.day=1}
    }
    if(!f.hasHourCycle&&(f.hour!==2||f.timeStyle!==4)){
      f.hourCycle=localeHourCycle(locale,0);
      f.hasHourCycle=true;
    }
  }
}

// ---------------------------------------------------------------------------
// The record (js_intl_datetimeformat_record.silk) and its construction
// (js_intl_datetimeformat_options.silk).

const FIELD_NAMES=['calendar','numberingSystem','weekday','era','year','month','day','hour','minute','second',
  'timeZoneName','dateStyle','timeStyle','fractionalSecondDigits','dayPeriod','hourCycle','formatMatcher',
  'hasCalendarOption','hasNumberingSystemOption','hasHour12','hour12','hasHourCycle','hasHourCycleOption',
  'hasFractionalSecondDigits','hasYearOption','hasMonthOption','hasDayOption'];
function makeFields(){
  return {calendar:CAL_GREGORY,numberingSystem:'latn',weekday:3,era:3,year:2,month:5,day:2,hour:2,minute:2,second:2,
    timeZoneName:6,dateStyle:4,timeStyle:4,fractionalSecondDigits:0,dayPeriod:3,hourCycle:1,formatMatcher:2,
    hasCalendarOption:false,hasNumberingSystemOption:false,hasHour12:false,hour12:false,hasHourCycle:false,
    hasHourCycleOption:false,hasFractionalSecondDigits:false,hasYearOption:false,hasMonthOption:false,hasDayOption:false};
}
function copyFields(f){
  const out=create(null);
  for(let i=0;i<FIELD_NAMES.length;i++)out[FIELD_NAMES[i]]=f[FIELD_NAMES[i]];
  return out;
}
const dtfSlots=slots();
function dtOptionText(options,name){
  const v=options[name];
  return v===undefined?undefined:toStr(v);
}
// The -u-hc- value of a raw (uncanonicalized) tag: 0..3, or -1.
function rawCycle(text){
  const s=cString(text);
  for(let i=0;i+6<=s.length;i++){
    if(s.slice(i,i+6)!=='-u-hc-')continue;
    const start=i+6;
    if(start+3>s.length)return -1;
    if(start+3<s.length&&s[start+3]!=='-')return -1;
    return indexOf(DT_CYCLE,s.slice(start,start+3));
  }
  return -1;
}
function rawCycleOf(locales){
  if(locales===undefined)return -1;
  if(typeof locales==='string')return rawCycle(locales);
  const boxed=toObj(locales);
  const first=boxed[0];
  if(typeof first!=='string')return -1;
  return rawCycle(first);
}
function readOptions(options,record){
  const f=record.fields;
  stringOption(options,'localeMatcher',['lookup','best fit'],1);
  const cal=dtOptionText(options,'calendar');
  if(cal!==undefined){
    if(!localeType(cal))throw new RangeErr('invalid calendar option');
    const selected=calendarOption(cal);
    if(selected!==-1){f.calendar=selected;f.hasCalendarOption=true}
  }
  const ns=dtOptionText(options,'numberingSystem');
  if(ns!==undefined){
    if(!localeType(ns))throw new RangeErr('invalid numberingSystem option');
    const selected=numberingOption(ns);
    if(selected!==undefined){f.numberingSystem=selected;f.hasNumberingSystemOption=true}
  }
  const h12=options.hour12;
  if(h12!==undefined){
    f.hasHour12=true;f.hour12=!!h12;f.hasHourCycle=true;
    f.hourCycle=localeHourCycle(record.locale,f.hour12?1:2);
  }
  const hc=stringOption(options,'hourCycle',DT_CYCLE,4);
  if(hc<4){
    f.hasHourCycleOption=true;f.hasHourCycle=true;f.hourCycle=hc;
    if(f.hasHour12)f.hourCycle=f.hour12?1:2;
  }
  const tz=dtOptionText(options,'timeZone');
  if(tz!==undefined){
    const offset=tz.length>0&&(tz[0]==='+'||tz[0]==='-');
    if((offset&&!zoneValid(tz))||(!offset&&native('tzFind',tz)===undefined))throw new RangeErr('invalid timeZone option');
    record.timeZone=normalizeZone(tz);
  }
  f.weekday=stringOption(options,'weekday',DT_WIDTH,3);
  f.era=stringOption(options,'era',DT_WIDTH,3);
  f.year=stringOption(options,'year',DT_NUMBER,2);f.hasYearOption=f.year!==2;
  f.month=stringOption(options,'month',DT_MONTH,5);f.hasMonthOption=f.month!==5;
  f.day=stringOption(options,'day',DT_NUMBER,2);f.hasDayOption=f.day!==2;
  f.dayPeriod=stringOption(options,'dayPeriod',DT_WIDTH,3);
  f.hour=stringOption(options,'hour',DT_NUMBER,2);
  f.minute=stringOption(options,'minute',DT_NUMBER,2);
  f.second=stringOption(options,'second',DT_NUMBER,2);
  const fractional=numberOption(options,'fractionalSecondDigits',1,3);
  if(fractional!==undefined){f.fractionalSecondDigits=fractional;f.hasFractionalSecondDigits=true}
  f.timeZoneName=stringOption(options,'timeZoneName',DT_ZONE,6);
  f.formatMatcher=stringOption(options,'formatMatcher',['basic','best fit'],2);
  const ds=stringOption(options,'dateStyle',DT_STYLE,4);
  const ts=stringOption(options,'timeStyle',DT_STYLE,4);
  if(ds!==4||ts!==4){
    const names=['weekday','era','year','month','day','dayPeriod','hour','minute','second','fractionalSecondDigits','timeZoneName'];
    for(let i=0;i<names.length;i++)if(options[names[i]]!==undefined)throw new TypeErr('conflicting formatting option');
    if(ds!==4){f.year=2;f.month=5;f.day=2;f.dateStyle=ds}
    if(ts!==4){f.hour=2;f.minute=2;f.second=2;f.timeStyle=ts}
  }
  if(!f.hasHourCycle&&(f.hour!==2||f.timeStyle!==4)){
    const ext=rawCycle(record.locale);
    f.hourCycle=ext<0?localeHourCycle(record.locale,0):ext;
    f.hasHourCycle=true;
  }
}
function preserveExtensions(record){
  const canonical=record.localeCanonical,f=record.fields;
  if(canonical===undefined)return;
  const ca=unicodeKey(canonical,'ca'),nu=unicodeKey(canonical,'nu'),hc=unicodeKey(canonical,'hc');
  let keepCa=false,keepNu=false,keepHc=false;
  if(ca!==undefined){
    const selected=calendarIndex(ca);
    keepCa=selected!==-1&&(!f.hasCalendarOption||selected===f.calendar);
  }
  if(nu!==undefined)keepNu=!f.hasNumberingSystemOption||nu===f.numberingSystem;
  if(hc!==undefined)keepHc=contains(DT_CYCLE,hc)&&!f.hasHour12&&(!f.hasHourCycleOption||hc===DT_CYCLE[f.hourCycle]);
  if(keepCa||keepNu||keepHc){
    let rebuilt=record.locale+'-u';
    if(keepCa)rebuilt+='-ca-'+ca;
    if(keepNu)rebuilt+='-nu-'+nu;
    if(keepHc)rebuilt+='-hc-'+hc;
    record.locale=rebuilt;
  }
}
function applyDefaults(f){
  if(f.dateStyle!==4||f.timeStyle!==4)return;
  if(f.weekday!==3||f.year!==2||f.month!==5||f.day!==2)return;
  if(f.dayPeriod!==3||f.hour!==2||f.minute!==2||f.second!==2||f.hasFractionalSecondDigits)return;
  f.year=1;f.month=1;f.day=1;
}
const canonicalCache=create(null);
let canonicalCount=0;
function buildRecord(locales,options){
  const record={locale:'',localeCanonical:undefined,timeZone:defaultTimeZone(),fields:makeFields(),
    zoneNames:null,zoneId:-1,contexts:create(null)};
  const f=record.fields;
  if(typeof locales==='string'){
    // A string canonicalizes without observable steps: do it once.
    let first=canonicalCache[locales];
    if(first===undefined){
      first=firstLocale(locales);
      if(canonicalCount++<256)canonicalCache[locales]=first;
    }
    record.locale=stripExtensions(first);
    f.calendar=defaultCalendar(record.locale);
    record.localeCanonical=first;
  }else{
    record.locale=extractLocale(locales);
    f.calendar=defaultCalendar(record.locale);
    record.localeCanonical=firstLocale(locales);
  }
  if(record.localeCanonical!==undefined){
    const ns=unicodeKey(record.localeCanonical,'nu');
    if(ns!==undefined){
      const selected=numberingOption(ns);
      if(selected!==undefined)f.numberingSystem=selected;
    }else f.numberingSystem=defaultNumbering(record.locale);
    const ca=unicodeKey(record.localeCanonical,'ca');
    if(ca!==undefined){
      const selected=calendarOption(ca);
      if(selected!==-1)f.calendar=selected;
    }
  }
  // The reference swallows exceptions of this extra raw lookup.
  let hc=-1;
  try{hc=rawCycleOf(locales)}catch(e){}
  if(hc>=0){f.hourCycle=hc;f.hasHourCycle=true}
  if(options!==undefined)readOptions(toObj(options),record);
  preserveExtensions(record);
  applyDefaults(f);
  // Formatters with equal resolved fields share fields, zone data and
  // rendering contexts: no record changes them after this point (formatRange
  // replaces fields with a copy).
  let key=record.locale+'\n'+record.localeCanonical+'\n'+record.timeZone;
  for(let i=0;i<FIELD_NAMES.length;i++)key+='\n'+f[FIELD_NAMES[i]];
  const shared=dtSharedRecords[key];
  if(shared!==undefined){
    record.fields=shared.fields;record.contexts=shared.contexts;
    record.zoneNames=shared.zoneNames;record.zoneId=shared.zoneId;
    return record;
  }
  record.zoneId=record.timeZone[0]==='+'||record.timeZone[0]==='-'?-1:zoneIndex(record.timeZone);
  if(f.timeZoneName!==6||f.timeStyle===0||f.timeStyle===1)
    record.zoneNames=loadZoneNames(record.locale,zoneRegion(record.locale),record.timeZone);
  if(dtSharedCount++<256)dtSharedRecords[key]={fields:f,contexts:record.contexts,zoneNames:record.zoneNames,zoneId:record.zoneId};
  return record;
}
const dtSharedRecords=create(null);
let dtSharedCount=0;
function dataProperty(o,name,value){define(o,name,{value,writable:true,enumerable:true,configurable:true})}
function resolvedOptionsOf(record){
  const s=record.fields,result={};
  dataProperty(result,'locale',record.locale);
  dataProperty(result,'calendar',CAL_NAMES[s.calendar]);
  dataProperty(result,'numberingSystem',s.numberingSystem);
  dataProperty(result,'timeZone',record.timeZone);
  if(s.hasHourCycle&&(s.hour!==2||s.timeStyle!==4))dataProperty(result,'hourCycle',DT_CYCLE[s.hourCycle]);
  if(s.hour!==2||s.timeStyle!==4)dataProperty(result,'hour12',s.hourCycle===0||s.hourCycle===1);
  if(s.weekday!==3)dataProperty(result,'weekday',DT_WIDTH[s.weekday]);
  if(s.era!==3)dataProperty(result,'era',DT_WIDTH[s.era]);
  if(s.year!==2)dataProperty(result,'year',DT_NUMBER[s.year]);
  if(s.month!==5)dataProperty(result,'month',DT_MONTH[s.month]);
  if(s.day!==2)dataProperty(result,'day',DT_NUMBER[s.day]);
  if(s.dayPeriod!==3)dataProperty(result,'dayPeriod',DT_WIDTH[s.dayPeriod]);
  if(s.hour!==2)dataProperty(result,'hour',DT_NUMBER[s.hour]);
  if(s.minute!==2)dataProperty(result,'minute',DT_NUMBER[s.minute]);
  if(s.second!==2)dataProperty(result,'second',DT_NUMBER[s.second]);
  if(s.hasFractionalSecondDigits)dataProperty(result,'fractionalSecondDigits',s.fractionalSecondDigits);
  if(s.timeZoneName!==6)dataProperty(result,'timeZoneName',DT_ZONE[s.timeZoneName]);
  if(s.dateStyle!==4)dataProperty(result,'dateStyle',DT_STYLE[s.dateStyle]);
  if(s.timeStyle!==4)dataProperty(result,'timeStyle',DT_STYLE[s.timeStyle]);
  return result;
}

// format, formatToParts.
function formatValue(record,input,wantParts){
  let ms,isTemporal=false;
  if(input===undefined)ms=timeClip(dateNow());
  else if(!isObject(input)||temporalKind(input)===2){
    // Not a Temporal object: the steps below reduce to ToNumber and TimeClip.
    ms=timeClip(toNum(input));
    if(ms!==ms)throw new RangeErr('Invalid time value');
  }else{
    if(isObject(input))checkOverlap(record.fields,input);
    const validated=validateFormattable(input);
    ms=validated.ms;isTemporal=validated.isTemporal;
  }
  let fields=record.fields,zone=record.timeZone;
  if(isTemporal){
    fields=copyFields(fields);
    if(isPlainKind(temporalKind(input))){zone='+00:00';fields.timeZoneName=6}
    resolveStyle(record.locale,fields,input);
  }
  return renderFormat(record,fields,zone,ms,wantParts);
}

// formatRange, formatRangeToParts (js_intl_datetimeformat_range.silk).
function samePart(a,b,i){
  const x=a[i],y=b[i];
  return x.type===y.type&&x.value===y.value;
}
function partSource(part,source){define(part,'source',{value:source,writable:true,enumerable:true,configurable:true})}
function formatRangeValue(record,start,end,wantParts){
  if(start===undefined||end===undefined)throw new TypeErr('date argument is undefined');
  const first=toFormattable(start),second=toFormattable(end);
  const startKind=temporalKind(start),endKind=temporalKind(end);
  const sameType=(startKind===2?0:startKind)===(endKind===2?0:endKind);
  if(first.isTemporal!==second.isTemporal||(first.isTemporal&&!sameType))
    throw new TypeErr('cannot format range between different types');
  const fields=copyFields(record.fields);
  let zone=record.timeZone;
  if(first.isTemporal){
    if(temporalCalendar(start,startKind)!==temporalCalendar(end,endKind))
      throw new RangeErr('cannot format range between different calendars');
    checkOverlap(fields,start);
    checkOverlap(fields,end);
    if(isPlainKind(startKind)){zone='+00:00';fields.timeZoneName=6}
  }
  let x=first.ms,y=second.ms;
  if(first.needsClip){x=timeClip(x);if(x!==x)throw new RangeErr('Invalid time value')}
  if(second.needsClip){y=timeClip(y);if(y!==y)throw new RangeErr('Invalid time value')}
  resolveStyle(record.locale,fields,start);
  // Instant and non-Temporal calls update the formatter itself.
  if(!isPlainKind(startKind))record.fields=fields;
  const startOut=renderOutput(record,fields,zone,x);
  const endOut=renderOutput(record,fields,zone,y);
  if(startOut.text===endOut.text){
    if(!wantParts)return startOut.text;
    const parts=dtPartsArray(startOut);
    for(let i=0;i<parts.length;i++)partSource(parts[i],'shared');
    return parts;
  }
  const expanded=expandStyles(fields);
  const ctx=renderContext(record,zone);
  const fx=extractFields(x,zone,ctx.zoneId),fy=extractFields(y,zone,ctx.zoneId);
  const hasDate=expanded.year!==2||expanded.month!==5||expanded.day!==2;
  const sameDate=fx.year===fy.year&&fx.month===fy.month&&fx.day===fy.day;
  const canShare=(sameDate&&hasDate)||expanded.month===3||expanded.month===4;
  if(!wantParts&&!canShare)return startOut.text+' – '+endOut.text;
  const startParts=dtPartsArray(startOut),endParts=dtPartsArray(endOut);
  const startLength=startParts.length,endLength=endParts.length;
  let prefix=0,suffix=0;
  if(canShare){
    let largest=-1;
    if(fx.year!==fy.year)largest=2;else if(fx.month!==fy.month)largest=1;else if(fx.day!==fy.day)largest=0;
    let firstDifference=0,lastDifference=-1;
    for(let i=0;i<startLength&&i<endLength;i++){
      if(!samePart(startParts,endParts,i)){
        if(lastDifference===-1)firstDifference=i;
        lastDifference=i;
      }
    }
    if(lastDifference===-1&&startLength>0&&endLength>0&&!samePart(startParts,endParts,0)){firstDifference=0;lastDifference=0}
    if(largest!==2){
      prefix=largest!==1?firstDifference:0;
      for(let i=lastDifference+1;i<startLength&&i<endLength;i++){
        if(!samePart(startParts,endParts,i))break;
        suffix++;
      }
    }
  }
  if(!wantParts){
    let s='';
    for(let i=0;i<startLength-suffix;i++)s+=startParts[i].value;
    s+=' – ';
    for(let i=prefix;i<endLength;i++)s+=endParts[i].value;
    return s;
  }
  const result=[];
  let n=0;
  const add=part=>{define(result,n++,{value:part,writable:true,enumerable:true,configurable:true})};
  for(let i=0;i<prefix;i++){partSource(startParts[i],'shared');add(startParts[i])}
  for(let i=prefix;i<startLength-suffix;i++){partSource(startParts[i],'startRange');add(startParts[i])}
  const separator={};
  dataProperty(separator,'type','literal');
  dataProperty(separator,'value',' – ');
  dataProperty(separator,'source','shared');
  add(separator);
  for(let i=prefix;i<endLength-suffix;i++){partSource(endParts[i],'endRange');add(endParts[i])}
  for(let i=endLength-suffix;i<endLength;i++){partSource(endParts[i],'shared');add(endParts[i])}
  return result;
}

// ---------------------------------------------------------------------------
// The constructor and prototype (js_intl_datetimeformat.silk).

let DateTimeFormatPrototype;
function DateTimeFormat(locales,options){
  const record=buildRecord(locales,options);
  const object=create(protoFrom(new.target===undefined?DateTimeFormat:new.target,DateTimeFormatPrototype));
  dtfSlots.set(object,record);
  if(new.target===undefined&&isDateTimeFormat(this)){
    try{define(this,FALLBACK_SYMBOL,{value:object,writable:false,enumerable:false,configurable:false})}catch(e){}
    return this;
  }
  return object;
}
// OrdinaryHasInstance(%DateTimeFormat%, value).
function isDateTimeFormat(value){
  if(!isObject(value))return false;
  for(let p=getProto(value);p!==null;p=getProto(p))if(p===DateTimeFormatPrototype)return true;
  return false;
}
function unwrapRecord(receiver){
  if(!isObject(receiver))throw new TypeErr('DateTimeFormat object expected');
  let record=dtfSlots.get(receiver);
  if(record!==undefined)return record;
  if(!isDateTimeFormat(receiver))throw new TypeErr('DateTimeFormat object expected');
  record=dtfSlots.get(receiver[FALLBACK_SYMBOL]);
  if(record===undefined)throw new TypeErr('DateTimeFormat object expected');
  return record;
}
DateTimeFormatPrototype={};
constructor(DateTimeFormat,'DateTimeFormat',0,DateTimeFormatPrototype);
methods(DateTimeFormat,{
  supportedLocalesOf(locales){return supportedLocalesOf(locales,arguments.length>1?arguments[1]:undefined)},
});
methods(DateTimeFormatPrototype,{
  get format(){
    const record=unwrapRecord(this);
    return anonymous(date=>formatValue(record,date,false),1);
  },
  formatToParts(date){return formatValue(unwrapRecord(this),date,true)},
  formatRange(startDate,endDate){return formatRangeValue(unwrapRecord(this),startDate,endDate,false)},
  formatRangeToParts(startDate,endDate){return formatRangeValue(unwrapRecord(this),startDate,endDate,true)},
  resolvedOptions(){return resolvedOptionsOf(unwrapRecord(this))},
});

// Date.prototype.toLocaleString, toLocaleDateString, toLocaleTimeString
// (js_intl_datetimeformat_locale.silk): the formatter made from the original
// constructor, after the reference's observable option injection.
function hasFields(options,time){
  if(options===undefined||options===null)return 0;
  const names=time?['hour','minute','second','timeStyle']:['weekday','year','month','day','dateStyle'];
  for(let i=0;i<names.length;i++){
    let value;
    try{value=options[names[i]]}catch(e){return -1}
    if(value!==undefined)return 1;
  }
  return 0;
}
function inject(options,name){
  try{define(options,name,{value:'numeric',writable:true,enumerable:true,configurable:true})}catch(e){}
}
// Records for calls without options, by part and locale string: making
// them observes nothing.
const dateLocaleRecords=create(null);
let dateLocaleCount=0;
function dateLocale(receiver,locales,options,part){
  const t=apply(dateValueOf,receiver,[]);
  if(t!==t)return 'Invalid Date';
  const hasOptions=options!==undefined;
  if(!hasOptions&&(locales===undefined||typeof locales==='string')){
    const key=part+(locales===undefined?'':'-'+locales);
    let record=dateLocaleRecords[key];
    if(record===undefined){
      const object={};
      if(part!==2){inject(object,'year');inject(object,'month');inject(object,'day')}
      if(part!==1){inject(object,'hour');inject(object,'minute');inject(object,'second')}
      record=buildRecord(locales,object);
      if(dateLocaleCount++<256)dateLocaleRecords[key]=record;
    }
    return formatValue(record,receiver,false);
  }
  const object=hasOptions?options:{};
  let addDate=false,addTime=false;
  if(part===3){
    let defaults=!hasOptions;
    if(hasOptions&&hasFields(object,false)===0)defaults=hasFields(object,true)===0;
    addDate=defaults;addTime=defaults;
  }else if(part===1)addDate=!hasOptions||hasFields(object,false)===0;
  else addTime=!hasOptions||hasFields(object,true)===0;
  if(addDate){inject(object,'year');inject(object,'month');inject(object,'day')}
  if(addTime){inject(object,'hour');inject(object,'minute');inject(object,'second')}
  // FormatDateTime on the new formatter's record, without its format getter.
  return formatValue(buildRecord(locales,object),receiver,false);
}
methods(Dt.prototype,{
  toLocaleString(){return dateLocale(this,arguments[0],arguments[1],3)},
  toLocaleDateString(){return dateLocale(this,arguments[0],arguments[1],1)},
  toLocaleTimeString(){return dateLocale(this,arguments[0],arguments[1],2)},
});
