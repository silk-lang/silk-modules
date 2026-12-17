// Intl.ListFormat (js_intl_listformat.silk, QuickJS intl/listformat.c) over
// the CLDR 48 list patterns of intl_list.silk (table `list`).
const LF_TYPES=['conjunction','disjunction','unit'];
const LF_STYLES=['long','short','narrow'];
const lfSlots=slots();

function lfOf(o){
  const r=lfSlots.get(o);
  if(r===undefined)throw new TypeErr('incompatible Intl receiver');
  return r;
}
// cldr.lookup: the locale up to its first singleton, then its parents, then und.
function lfPatterns(r){
  if(r.patterns!==undefined)return r.patterns;
  const locale=lower(r.locale);
  let end=locale.length;
  for(let at=0;at+2<locale.length;at++)if(locale[at]==='-'&&locale[at+2]==='-'){end=at;break}
  let row=null,tag=locale.slice(0,end);
  while(tag.length>0){
    row=data('list',tag);
    if(row!==null)break;
    const cut=tag.lastIndexOf('-');
    tag=cut===-1?'':tag.slice(0,cut);
  }
  if(row===null)row=data('list','und');
  const sets=data('list','#sets');
  const set=sets[row[r.type*3+r.style]];
  r.patterns={start:set[0],middle:set[1],end:set[2],pair:set[3]};
  return r.patterns;
}
// The literal before element index of count.
function lfSeparator(p,index,count){
  if(count===2)return p.pair[0];
  if(index===1)return p.start[0];
  if(index===count-1)return p.end[0];
  return p.middle[0];
}
// The trailing literal: the `after` texts of the applied patterns, innermost first.
function lfTrailer(p,count){
  if(count<2)return '';
  if(count===2)return p.pair[1];
  let out=p.end[1];
  for(let i=3;i<count;i++)out+=p.middle[1];
  return out+p.start[1];
}
// Elements stop at their first NUL, as C strings in the reference.
function lfElement(s){
  const nul=s.indexOf('\0');
  return nul===-1?s:s.slice(0,nul);
}
function lfClose(iterator){
  try{
    const ret=iterator.return;
    if(ret!==undefined&&ret!==null)apply(ret,iterator,[]);
  }catch(e){}
}
// The intrinsic array iterator, captured before user code runs.
const lfArrayValues=A.prototype[iteratorSymbol];
const lfArrayNext=getProto([][iteratorSymbol]()).next;
function lfPut(list,v){list[list.length]=v;list.length++}
// StringListFromIterable, into a null-prototype list.
function lfStringList(input){
  const list=create(null);
  list.length=0;
  if(input===undefined)return list;
  const getIterator=input===null?undefined:input[iteratorSymbol];
  if(!callable(getIterator))throw new TypeErr('value is not iterable');
  const iterator=apply(getIterator,input,[]);
  if(!isObject(iterator))throw new TypeErr('iterator must be an object');
  const next=iterator.next;
  if(getIterator===lfArrayValues&&next===lfArrayNext&&isArray(input)){
    // %ArrayIteratorPrototype%.next over an Array: the same reads of length
    // and the elements, without result objects.
    for(let i=0;;i++){
      let len=input.length;
      if(typeof len!=='number'||len!==trunc(len))len=trunc(toNum(len));
      if(!(i<len))return list;
      const value=input[i];
      if(typeof value!=='string'){
        lfClose(iterator);
        throw new TypeErr('iterable yielded non-string value');
      }
      lfPut(list,value);
    }
  }
  for(;;){
    const result=apply(next,iterator,[]);
    if(!isObject(result))throw new TypeErr('iterator result must be an object');
    if(result.done)return list;
    const value=result.value;
    if(typeof value!=='string'){
      lfClose(iterator);
      throw new TypeErr('iterable yielded non-string value');
    }
    lfPut(list,value);
  }
}

function ListFormat(locales,options){
  if(new.target===undefined)throw new TypeErr('Intl.ListFormat must be called with new');
  const record={locale:extractLocale(locales),type:0,style:0,patterns:undefined};
  if(arguments.length>1){
    const o=getOptionsObject(options);
    stringOption(o,'localeMatcher',['lookup','best fit'],1);
    record.type=stringOption(o,'type',LF_TYPES,0);
    record.style=stringOption(o,'style',LF_STYLES,0);
  }
  const object=create(protoFrom(new.target,ListFormatPrototype));
  lfSlots.set(object,record);
  return object;
}
const ListFormatPrototype={};
methods(ListFormatPrototype,{
  format(list){
    const r=lfOf(this);
    const items=lfStringList(list);
    const count=items.length;
    const p=lfPatterns(r);
    let out='';
    for(let i=0;i<count;i++){
      if(i>0)out+=lfSeparator(p,i,count);
      out+=lfElement(items[i]);
    }
    return out+lfTrailer(p,count);
  },
  formatToParts(list){
    const r=lfOf(this);
    const items=lfStringList(list);
    const count=items.length;
    const p=lfPatterns(r);
    const out=[];
    // Plain assignment: setters on Object.prototype are observable, as in the reference.
    const part=(type,value)=>{const o={};o.type=type;o.value=value;push(out,o)};
    for(let i=0;i<count;i++){
      if(i>0)part('literal',lfSeparator(p,i,count));
      part('element',lfElement(items[i]));
    }
    const after=lfTrailer(p,count);
    if(after.length>0)part('literal',after);
    return out;
  },
  resolvedOptions(){
    const r=lfOf(this);
    const out={};
    const put=(name,value)=>define(out,name,{value,writable:true,enumerable:true,configurable:true});
    put('locale',r.locale);
    put('type',LF_TYPES[r.type]);
    put('style',LF_STYLES[r.style]);
    return out;
  },
});
constructor(ListFormat,'ListFormat',0,ListFormatPrototype);
method(ListFormat,'supportedLocalesOf',{supportedLocalesOf(locales,options){return supportedLocalesOf(locales,options)}}.supportedLocalesOf,1);
