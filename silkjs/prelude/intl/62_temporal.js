// Temporal objects in Intl (js_intl_datetimeformat_temporal.silk and the
// toLocaleString adapters of js_temporal_object.silk and
// js_temporal_zoneddatetime_locale.silk).
//
// Temporal is a separate prelude that loads after this one, possibly lazily.
// While its hidden __temporal hook is on the global object, this prelude
// leaves a hidden __intlTemporal handshake beside it. The Temporal prelude
// calls it once with its brand checks and slot reads, which no user code can
// replace, and gets back the toLocaleString implementation; it then deletes
// the handshake together with its own hook.
//
// api.kind(v): 0 not an object, 1 Instant, 2 other object, 3 PlainDate,
// 4 PlainDateTime, 5 PlainTime, 6 PlainYearMonth, 7 PlainMonthDay,
// 8 ZonedDateTime, 9 Duration. api.fields(v): ISO [year, month, day, hour,
// minute, second, millisecond] of a plain type (time 12:00 for date types,
// 1970-01-01 for PlainTime). api.epochMs(v): floor milliseconds of an Instant
// or ZonedDateTime. api.calendar(v), api.timeZone(v), api.duration(v): the
// ten Duration fields, years first.

// intl.optionsHaveFields: whether any date (or time) option is present.
function dtOptionsHave(options,time){
  if(options===undefined||options===null)return false;
  const names=time?['hour','minute','second','timeStyle']:['weekday','year','month','day','dateStyle'];
  for(let i=0;i<names.length;i++)if(options[names[i]]!==undefined)return true;
  return false;
}
function dtDefine(o,name,value){define(o,name,{value,writable:true,enumerable:true,configurable:true})}
function dtCheckCalendar(receiver,record,isoMatchesAny){
  const formatterCalendar=resolvedOptionsOf(record).calendar;
  const objectCalendar=dtTemporal.calendar(receiver);
  let mismatch=formatterCalendar!==objectCalendar;
  if(isoMatchesAny)mismatch=mismatch&&formatterCalendar!=='iso8601'&&objectCalendar!=='iso8601';
  if(mismatch)throw new RangeErr('calendar mismatch');
}
// js_temporal_object.localeString for the plain types, Instant and Duration.
function dtLocaleString(receiver,kind,locales,options){
  if(kind===9){
    const formatter=new DurationFormat(locales,options);
    return duFormat(duThis(formatter),receiver,false);
  }
  if(options===undefined||options===null)options={};
  if(isObject(options)){
    const hasDate=dtOptionsHave(options,false),hasTime=dtOptionsHave(options,true);
    const hasDateStyle=options.dateStyle!==undefined,hasTimeStyle=options.timeStyle!==undefined;
    const dateOnly=kind===3||kind===6||kind===7,timeOnly=kind===5;
    if(dateOnly&&hasTimeStyle)throw new TypeErr('timeStyle option is not allowed for this Temporal type');
    if(timeOnly&&hasDateStyle)throw new TypeErr('dateStyle option is not allowed for this Temporal type');
    if(!hasDateStyle&&!hasTimeStyle){
      const both=!dateOnly&&!timeOnly&&!hasDate&&!hasTime;
      const addDate=(dateOnly&&!hasDate)||both,addTime=(timeOnly&&!hasTime)||both;
      if(addDate){dtDefine(options,'year','numeric');dtDefine(options,'month','numeric');dtDefine(options,'day','numeric')}
      if(addTime){dtDefine(options,'hour','numeric');dtDefine(options,'minute','numeric');dtDefine(options,'second','numeric')}
    }
  }
  const formatter=new DateTimeFormat(locales,options);
  const record=dtfSlots.get(formatter);
  if(kind===3||kind===4||kind===6||kind===7)dtCheckCalendar(receiver,record,kind===3||kind===4);
  return formatValue(record,receiver,false);
}
// js_temporal_zoneddatetime_locale.format: the object's own time zone.
function dtZonedLocaleString(receiver,locales,options){
  if(isObject(options)&&('timeZone' in options))throw new TypeErr('timeZone option disallowed');
  if(options===undefined)options={};
  if(isObject(options)){
    options.timeZone=dtTemporal.timeZone(receiver);
    const dateStyle=options.dateStyle!==undefined,timeStyle=options.timeStyle!==undefined;
    const date=dtOptionsHave(options,false),time=dtOptionsHave(options,true);
    if(!dateStyle&&!timeStyle&&!date&&!time){
      const names=['year','month','day','hour','minute','second'];
      for(let i=0;i<6;i++)dtDefine(options,names[i],'numeric');
    }
    if(!dateStyle&&!timeStyle&&!('timeZoneName' in options))dtDefine(options,'timeZoneName','short');
  }
  const formatter=new DateTimeFormat(locales,options);
  const record=dtfSlots.get(formatter);
  dtCheckCalendar(receiver,record,true);
  return formatValue(record,dtTemporal.epochMs(receiver),false);
}

if(getOwn(globalThis,'__temporal')!==undefined){
  define(globalThis,'__intlTemporal',{value:function(api){
    dtTemporal=api;
    duTemporalFields=function(o){return api.kind(o)===9?api.duration(o):undefined};
    return function(receiver,locales,options){
      const kind=api.kind(receiver);
      return kind===8?dtZonedLocaleString(receiver,locales,options):dtLocaleString(receiver,kind,locales,options);
    };
  },writable:true,configurable:true});
}
