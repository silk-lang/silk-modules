// Intl.Segmenter (js_intl_segmenter.silk, QuickJS intl/segmenter.c). The
// boundaries come from intl_native_segmenter.silk, which walks the text's UTF-8
// by byte offset: a Segments object or iterator keeps the offset next to the
// UTF-16 index, so iterating a string costs O(length) in all.
const SG_GRANULARITY=['grapheme','word','sentence'];
const SG_AVAILABLE=['ar','de','en','fr','hi','it','ja','ko','sr','zh'];
const sgSegmenterSlots=slots(),sgSegmentsSlots=slots(),sgIteratorSlots=slots();
const sgIteratorPrototype=getProto(getProto([][iteratorSymbol]()));

function sgAvailable(locale){
  if(locale.length<2)return false;
  for(let i=0;i<SG_AVAILABLE.length;i++){
    const name=SG_AVAILABLE[i];
    if(locale[0]===name[0]&&locale[1]===name[1]&&(locale.length===2||locale[2]==='-'))return true;
  }
  return false;
}
function sgOf(slotsOf,o){
  const r=slotsOf.get(o);
  if(r===undefined)throw new TypeErr('incompatible Intl receiver');
  return r;
}
// A segment data object. Literals define their properties, so setters on
// Object.prototype stay unseen.
function sgData(segment,string,granularity,index,word){
  return granularity===1?{segment,index,input:string,isWordLike:word}:{segment,index,input:string};
}

function Segmenter(locales,options){
  if(new.target===undefined)throw new TypeErr('Intl.Segmenter must be called with new');
  const o=create(protoFrom(new.target,SegmenterPrototype));
  const list=localeList(locales);
  let locale='en-US';
  for(let i=0;i<list.length;i++)if(sgAvailable(list[i])){locale=list[i];break}
  const opts=toOptions(options);
  stringOption(opts,'localeMatcher',['lookup','best fit'],1);
  const granularity=stringOption(opts,'granularity',SG_GRANULARITY,0);
  sgSegmenterSlots.set(o,{locale,granularity});
  return o;
}
const SegmenterPrototype={};
methods(SegmenterPrototype,{
  segment(string){
    const r=sgOf(sgSegmenterSlots,this);
    const text=toStr(string);
    const out=create(sgSegmentsPrototype);
    sgSegmentsSlots.set(out,{granularity:r.granularity,string:text});
    return out;
  },
  resolvedOptions(){
    const r=sgOf(sgSegmenterSlots,this);
    const out={};
    define(out,'locale',{value:r.locale,writable:true,enumerable:true,configurable:true});
    define(out,'granularity',{value:SG_GRANULARITY[r.granularity],writable:true,enumerable:true,configurable:true});
    return out;
  },
});
constructor(Segmenter,'Segmenter',0,SegmenterPrototype);
method(Segmenter,'supportedLocalesOf',{supportedLocalesOf(locales,options){return supportedLocalesOf(locales,options)}}.supportedLocalesOf,1);

const sgSegmentsPrototype={};
methods(sgSegmentsPrototype,{
  containing(index){
    const r=sgOf(sgSegmentsSlots,this);
    let n=toNum(index);
    n=n!==n?0:trunc(n);
    if(n<0)return undefined;
    const s=r.string,g=r.granularity;
    const segment=native('sgContaining',s,g,n,0);
    if(segment==='')return undefined;
    const start=native('sgContaining',s,g,n,1);
    return sgData(segment,s,g,trunc(start/2),start%2===1);
  },
  [iteratorSymbol](){
    const r=sgOf(sgSegmentsSlots,this);
    const it=create(sgSegmentIteratorPrototype);
    sgIteratorSlots.set(it,{granularity:r.granularity,string:r.string,offset:0,index:0});
    return it;
  },
});

// Symbol-keyed method names are not inferred by every engine build.
define(sgSegmentsPrototype[iteratorSymbol],'name',{value:'[Symbol.iterator]',configurable:true});

const sgSegmentIteratorPrototype=create(sgIteratorPrototype);
methods(sgSegmentIteratorPrototype,{
  next(){
    const r=sgOf(sgIteratorSlots,this);
    const s=r.string,g=r.granularity;
    const end=native('sgNext',s,g,r.offset);
    if(end<0)return {value:undefined,done:true};
    const stop=trunc(end/2);
    const start=g===2?0:r.offset;
    const index=g===2?0:r.index;
    const segment=native('sgSlice',s,start,stop);
    r.offset=stop;
    r.index=index+segment.length;
    return {value:sgData(segment,s,g,index,end%2===1),done:false};
  },
});
tag(sgSegmentIteratorPrototype,'Segmenter String Iterator');
