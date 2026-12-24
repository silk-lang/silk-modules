import {InvalidUiWireError,UiMutationFailedError,type UiHitMirrorEntry} from '../generated/index.ts'

// Isolate slot IDs and style/hover state by instantiating the small retained
// Silk UI guest once per surface. Its draw records feed the SVG rasterizer.
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const keys=['color','background-color','font-size','font-weight','font-family','opacity','border-color','border-radius']

// The checked pass of lib/gfx/modules/motion/src/ui_wire.silk. It rejects a
// malformed batch before any mutation, then rewrites the operations the
// Silk UI guest reads differently: font families are kept by the host, raw
// CSS sheets (actions 4 and 5) become one CSSOM source, and starting styles
// and operations the guest has no node type for are left out.
const KEYFRAME_SHEET=0x80000001
const malformed=():never=>{throw new InvalidUiWireError({detail:'malformed UI mutation wire batch'})}
const utf8=new TextDecoder('utf-8',{fatal:true})
class WireReader{
  at=0
  private view:DataView
  constructor(readonly bytes:Uint8Array){this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)}
  byte(){if(this.at>=this.bytes.length)malformed();return this.bytes[this.at++]!}
  word(){if(this.bytes.length-this.at<4)malformed();this.at+=4;return this.view.getUint32(this.at-4,true)}
  number(){this.word();this.word()}
  text(){
    const n=this.word()
    if(n>this.bytes.length-this.at)malformed()
    this.at+=n
    try{return utf8.decode(this.bytes.subarray(this.at-n,this.at))}catch{return malformed()}
  }
  arg(){
    const tag=this.byte()
    if(tag===1)this.number()
    else if(tag===2)this.text()
    else if(tag!==0&&tag!==3&&tag!==4)malformed()
  }
}
const guestOps=new Set([1,2,3,4,5,6,7,8,9,11,12,13,14,20,21,29,33,34,38])
interface Node {
  text:string
  bytes?:Uint8Array
  props:Map<string,string>
  rules:Map<number,string>
  surface?:{id:number;width:number;height:number;opaque:boolean}
}
interface Keyframe {offset:number;declarations:string}
/** A laid out text node, in surface layout units. */
export interface UiTextRun {text:string;family:string;size:number;weight:number;x:number;y:number;width:number;rtl:boolean}
/** Widest line and line count of a text broken at maxWidth, or unbroken when it is 0. */
export type UiMeasure=(text:string,family:string,size:number,weight:number,maxWidth:number)=>{width:number;lines:number}|undefined
/** Metrics of the face a family list resolves to, in px at `size`. */
export type UiFace=(family:string,size:number,weight:number)=>{ascent:number;descent:number;lineGap:number;capHeight:number;xHeight:number}|undefined
// The guest's ::first-letter font keys: the block's id with this bit.
const LETTER_KEY=0x40000000
const utf8Encoder=new TextEncoder()
// Without faces, estimate each character at 0.55em and break between words.
const estimate=(text:string,size:number,maxWidth:number)=>{
  const advance=(s:string)=>[...s].length*size*0.55,words=text.split(/\s+/).filter(Boolean)
  if(!(maxWidth>0))return {width:advance(text),lines:1}
  let width=0,lines=1,line=0
  for(const word of words){
    const w=advance(word)
    if(line>0&&line+advance(' ')+w>maxWidth){lines++;line=w}
    else line+=(line>0?advance(' '):0)+w
    width=Math.max(width,line)
  }
  return {width,lines}
}
// The guest's C allocator (css_layout lists allocate), as assets/heap.mjs
// gives the engine guests: size-binned free lists over a growing top.
const guestHeap=(memory:()=>WebAssembly.Memory)=>{
  let top=-1
  const live=new Map<number,number>(),bins=new Map<number,number[]>()
  const malloc=(size:number,alignment=16)=>{
    const m=memory()
    if(top<0)top=m.buffer.byteLength
    size=Math.max(16,Math.ceil((size>>>0)/16)*16)
    const list=alignment===16?bins.get(size):undefined
    if(list?.length){const ptr=list.pop()!;live.set(ptr,size);return ptr}
    const ptr=Math.ceil(top/alignment)*alignment,end=ptr+size
    if(end>0x7fffffff)return 0
    const extra=end-m.buffer.byteLength
    if(extra>0){try{m.grow(Math.ceil(extra/65536))}catch{return 0}}
    top=end
    live.set(ptr,size)
    return ptr
  }
  const free=(ptr:number)=>{
    const size=ptr?live.get(ptr):undefined
    if(!size)return
    live.delete(ptr)
    if(ptr+size===top)top=ptr
    else{let list=bins.get(size);if(!list)bins.set(size,list=[]);list.push(ptr)}
  }
  return {
    malloc:(size:number)=>malloc(size),
    free,
    calloc:(n:number,size:number)=>{
      const bytes=(n>>>0)*(size>>>0)
      if(bytes>0x7fffffff)return 0
      const ptr=malloc(bytes)
      if(ptr)new Uint8Array(memory().buffer,ptr,bytes).fill(0)
      return ptr
    },
    realloc:(ptr:number,size:number)=>{
      if(!ptr)return malloc(size)
      if(!size){free(ptr);return 0}
      const old=live.get(ptr)??0
      if(old>=(size>>>0))return ptr
      const next=malloc(size)
      if(next){new Uint8Array(memory().buffer).copyWithin(next,ptr,ptr+old);free(ptr)}
      return next
    },
    posix_memalign:(slot:number,align:number,size:number)=>{
      if(align<4||(align&(align-1)))return 22
      const ptr=malloc(size,Math.max(align,16))
      if(!ptr)return 12
      new DataView(memory().buffer).setUint32(slot,ptr,true)
      return 0
    },
  }
}
const inheritedKeys=['color','font-size','font-weight','font-family','direction','pointer-events']
export class SilkUi {
  private nodes=new Map<number,Node>()
  private instance:WebAssembly.Instance
  private wire:Uint8Array=new Uint8Array()
  private drawn:string[]=[]
  private pending:Keyframe[]=[]
  private keyframes=new Map<string,Keyframe[]>()
  private text:string[]=[]
  readonly hits:UiHitMirrorEntry[]=[]
  /** Text runs of the last frame, in draw order. */
  readonly runs:UiTextRun[]=[]
  private targets:UiHitMirrorEntry[]=[]
  private records:{id:number;parent:number;z:number;svg:string[];hit:UiHitMirrorEntry;target:boolean}[]=[]
  // This frame's record of each drawn node, for the text runs that follow it.
  private drawnBy=new Map<number,{svg:string[]}>()
  private advances=new Map<string,number>()
  // Paint order: each node before its children, and siblings stably sorted
  // by the z-index of positioned elements, as CSS stacking orders them.
  private stack(){
    const byParent=new Map<number,typeof this.records>(),ids=new Set(this.records.map(r=>r.id))
    const roots:typeof this.records=[]
    for(const r of this.records){
      if(r.parent===r.id||!ids.has(r.parent)){roots.push(r);continue}
      let list=byParent.get(r.parent)
      if(!list){list=[];byParent.set(r.parent,list)}
      list.push(r)
    }
    const visit=(list:typeof this.records,depth:number)=>{
      const sorted=list.map((r,i)=>({r,i})).sort((a,b)=>a.r.z-b.r.z||a.i-b.i)
      for(const {r} of sorted){
        this.drawn.push(...r.svg)
        this.hits.push(r.hit)
        if(r.target)this.targets.push(r.hit)
        const kids=byParent.get(r.id)
        if(kids&&depth<4096)visit(kids,depth+1)
      }
    }
    visit(roots,0)
  }
  /** Hit mirror entries, topmost first, without pointer-events: none nodes. */
  snapshot(){return this.targets.slice().reverse()}
  private parents=new Map<number,number>()
  private effective=new Map<number,Map<string,string>>()
  /** Measures with the engine's registered faces when set. */
  measure?:UiMeasure
  /** SVG path data of a wrapped run at its box origin, when the engine can shape it. */
  textPath?:(text:string,family:string,size:number,weight:number,width:number,rtl:boolean)=>string|undefined
  /** Face metrics for laying text out in the guest; estimated when unset. */
  face?:UiFace
  /** Changes when the faces that measure text change. */
  fonts?:()=>number
  private fontsSeen=-1
  constructor(module:WebAssembly.Module){
    const read=(p:number,n:number)=>new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(this.memory.buffer,p,n))
    this.instance=new WebAssembly.Instance(module,{env:{
      sqrt:Math.sqrt,cbrt:Math.cbrt,sin:Math.sin,cos:Math.cos,floor:Math.floor,atan2:Math.atan2,pow:Math.pow,
      ...guestHeap(()=>this.memory),
      silkui_role:()=>0,
      silkui_keyframe:(offset:number,p:number,n:number)=>{
        this.pending.push({offset,declarations:read(p,n)})
      },
      silkui_keyframes:(p:number,n:number)=>{
        this.keyframes.set(read(p,n),this.pending)
        this.pending=[]
      },
      silkui_surface:(id:number,surface:number,width:number,height:number,opaque:number)=>{
        this.node(id).surface={id:surface>>>0,width:width>>>0,height:height>>>0,opaque:!!opaque}
      },
      silkui_take:(p:number,n:number)=>{new Uint8Array(this.memory.buffer,p,n).set(this.wire);return n},
      silkui_text:(id:number,p:number,n:number)=>{const node=this.node(id);node.text=read(p,n);node.bytes=undefined;return 0},
      // The guest lays text out with css_layout (text_layout): it measures
      // runs and reads metrics in the font of an element or ::first-letter
      // key, and draws each line as a run of a text node's UTF-8 bytes.
      silkui_link:(id:number,parent:number)=>{this.parents.set(id,parent)},
      silkui_advance:(key:number,size:number,p:number,n:number)=>this.advance(key,size,read(p,n)),
      silkui_face:(key:number,size:number,out:number)=>{
        const font=this.fontOf(key),m=this.face?.(font.family,size,font.weight)
        if(!m)return 0
        new Float32Array(this.memory.buffer,out,5).set([m.ascent,m.descent,m.lineGap,m.capHeight,m.xHeight])
        return 1
      },
      silkui_run:(id:number,style:number,start:number,end:number,x:number,y:number,w:number,h:number,size:number)=>{
        const node=this.node(id)
        node.bytes??=utf8Encoder.encode(node.text)
        const text=new TextDecoder().decode(node.bytes.subarray(start,end)).trimEnd()
        const record=this.drawnBy.get(style&~LETTER_KEY)
        if(!text||!record)return
        const font=this.fontOf(style),rtl=font.style.get('direction')==='rtl'
        const color=xml(font.style.get('color')||'black')
        const d=this.textPath?.(text,font.family,size,font.weight,0,rtl)
        if(d!==undefined){
          if(d)record.svg.push(`<path transform="translate(${x} ${y})" d="${d}" fill="${color}"/>`)
        }else record.svg.push(`<text x="${x}" y="${y+size}" font-size="${size}" font-weight="${font.weight}"${font.family?` font-family="${xml(font.family)}"`:''} fill="${color}">${xml(text)}</text>`)
        this.text.push(text)
        // One line each: extrusion shapes it unbroken.
        this.runs.push({text,family:font.family,size,weight:font.weight,x,y,width:0,rtl})
      },
      silkui_property:(id:number,key:number,p:number,n:number)=>{
        const props=this.node(id).props
        if(n)props.set(keys[key]!,read(p,n))
        else props.delete(keys[key]!)
      },
      silkui_style:(id:number,state:number,p:number,n:number)=>{this.node(id).rules.set(state,read(p,n))},
      silkui_measure:(id:number,size:number)=>this.wrap(id,size,0).width,
      // The widest line when every soft wrap opportunity breaks.
      silkui_min_content:(id:number,size:number)=>this.wrap(id,size,0.01).width,
      silkui_lines:(id:number,size:number,width:number)=>this.wrap(id,size,Math.max(width,0.01)).lines,
      silkui_draw:(id:number,kind:number,parent:number,state:number,x:number,y:number,w:number,h:number)=>{
        const hit={nodeId:id,minX:x,minY:y,maxX:x+w,maxY:y+h,ambiguous:false}
        const node=this.node(id)
        this.parents.set(id,parent)
        const props=new Map(node.props)
        const base=this.effective.get(parent)
        if(base)for(const key of inheritedKeys)if(!props.has(key)&&base.has(key))props.set(key,base.get(key)!)
        for(const [bit,s] of node.rules)if(!bit||(bit&state)){
          for(const decl of s.split(';')){
            const at=decl.indexOf(':')
            if(at>0)props.set(decl.slice(0,at).trim(),decl.slice(at+1).trim())
          }
        }
        const svg:string[]=[]
        const z=parseInt(props.get('z-index')??'',10),position=props.get('position')??'static'
        this.records.push({id,parent,z:position!=='static'&&Number.isFinite(z)?z:0,svg,hit,target:props.get('pointer-events')!=='none'})
        this.drawnBy.set(id,{svg})
        const bg=props.get('background-color')||props.get('background')
        if(bg)svg.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${parseFloat(props.get('border-radius')??'')||0}" fill="${xml(bg)}"/>`)
        this.effective.set(id,props)
        // Bit 0x100: the guest sends this text as runs, one per line.
        if(node.text&&!(kind&0x100)){
          const size=parseFloat(props.get('font-size')??'')||16
          const family=props.get('font-family')??'',weight=parseFloat(props.get('font-weight')??'')||400
          const face=family?` font-family="${xml(family)}"`:''
          const d=this.textPath?.(node.text,family,size,weight,w,props.get('direction')==='rtl')
          if(d!==undefined){
            if(d)svg.push(`<path transform="translate(${x} ${y})" d="${d}" fill="${xml(props.get('color')||'black')}"/>`)
          }else svg.push(`<text x="${x}" y="${y+size}" font-size="${size}" font-weight="${weight}"${face} fill="${xml(props.get('color')||'black')}">${xml(node.text)}</text>`)
          this.text.push(node.text)
          this.runs.push({text:node.text,family,size,weight,x,y,width:w,rtl:props.get('direction')==='rtl'})
        }
      },
    }})
    // Text lays out in css_layout: it wraps around floats and their
    // shape-outside, and ::first-letter takes initial-letter.
    ;(this.instance.exports.text_layout as ((on:number)=>number)|undefined)?.(1)
  }
  // The font of an element, or of a block's ::first-letter (its own
  // properties over the block's).
  private fontOf(key:number){
    const style=this.inherited(key&~LETTER_KEY)
    if(key&LETTER_KEY)for(const [k,v] of this.node(key).props)style.set(k,v)
    return {family:style.get('font-family')??'',weight:parseFloat(style.get('font-weight')??'')||400,style}
  }
  private advance(key:number,size:number,text:string){
    const font=this.fontOf(key),cacheKey=font.family+'|'+font.weight+'|'+size+'|'+text
    let width=this.advances.get(cacheKey)
    if(width!==undefined)return width
    const measure=(t:string)=>{
      const m=this.measure?.(t,font.family,size,font.weight,0)
      return m&&m.width>=0?m.width:estimate(t,size,0).width
    }
    // A shaped line hangs its edge spaces: measure them between letters.
    width=/^\s|\s$/.test(text)?measure('x'+text+'x')-measure('xx'):measure(text)
    if(!(width>=0))width=0
    if(this.advances.size>65536)this.advances.clear()
    this.advances.set(cacheKey,width)
    return width
  }
  private wrap(id:number,size:number,maxWidth:number){
    const node=this.node(id),style=this.inherited(id)
    const m=this.measure?.(node.text,style.get('font-family')??'',size,parseFloat(style.get('font-weight')??'')||400,maxWidth)
    return m&&m.width>=0&&m.lines>=1?m:estimate(node.text,size,maxWidth)
  }
  private sheets=new Map<number,string>()
  // Returns the batch for the guest. Throws before any state changes.
  private transcode(wire:Uint8Array){
    const r=new WireReader(wire),parts:Uint8Array[]=[],families:[number,string][]=[]
    const sheets=new Map(this.sheets)
    let restyle=false
    while(r.at<wire.length){
      const start=r.at,op=r.byte()
      let keep=guestOps.has(op)
      if(op===20){r.number();r.text()}
      else if(op===21)r.text()
      else{
        const id=r.word()
        if([1,2,6,38,8,18,31].includes(op)){
          const word=r.word()
          if(op===8&&word>4)keep=false
        }
        else if(op===3||op===15){r.word();r.word()}
        else if([4,11,12,13,19,29,34,37].includes(op)){}
        else if(op===5||op===17)r.text()
        else if(op===16)families.push([id,r.text()])
        else if(op===27){
          const sheet=r.word(),encoded=r.text()
          if(id>5||sheet===KEYFRAME_SHEET||(id!==0&&(sheet===0||sheet>=0x80000000)))malformed()
          if(id===4||id===5){sheets.set(sheet,encoded);restyle=true}
          else{
            if(id===3&&sheets.delete(sheet))restyle=true
            keep=id!==3||!this.sheets.has(sheet)
          }
        }
        else if(op===7||op===23||op===24){
          const state=r.word();r.text()
          if(op===7&&state>4)keep=false
        }
        else if(op===9){r.text();r.arg()}
        else if(op===10){r.byte();r.number();r.number();r.number()}
        else if(op===14){r.number();r.number()}
        else if(op===35){r.word();r.number();r.number();r.number();r.number()}
        else if(op===36){
          const count=r.word()
          if(count>(wire.length-r.at)/8)malformed()
          r.at+=count*8
        }
        else if(op===28||op===25){if(op===28)r.text();else r.word();r.byte()}
        else if(op===30){r.word();r.text();r.word();r.word()}
        else if(op===32){r.word();r.text();r.byte();r.text()}
        else if(op===33){r.word();r.word();r.word();r.byte()}
        else if(op===22){r.text();r.text();r.text()}
        else if(op===26){r.word();r.word();r.text()}
        else malformed()
      }
      if(keep)parts.push(wire.subarray(start,r.at))
    }
    if(restyle){
      const source=new TextEncoder().encode([...sheets.values()].join('\n'))
      const head=new Uint8Array(9)
      head[0]=39
      new DataView(head.buffer).setUint32(5,source.length,true)
      parts.push(head,source)
    }
    const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0))
    let at=0
    for(const p of parts){out.set(p,at);at+=p.length}
    return {out,sheets,families}
  }
  private get memory(){return this.instance.exports.memory as WebAssembly.Memory}
  private node(id:number){
    let n=this.nodes.get(id)
    if(!n){n={text:'',rules:new Map(),props:new Map()};this.nodes.set(id,n)}
    return n
  }
  // Lay out in logical units and emit a document that fills the physical extent.
  frame(width:number,height:number,pixelWidth:number,pixelHeight:number,wire:Uint8Array=new Uint8Array()){
    const batch=this.transcode(wire)
    this.wire=wire=batch.out
    this.sheets=batch.sheets
    for(const [id,family] of batch.families)this.node(id).props.set('font-family',family)
    const fonts=this.fonts?.()??0
    if(fonts!==this.fontsSeen){
      this.fontsSeen=fonts
      this.advances.clear()
      ;(this.instance.exports.text_fonts_changed as (()=>void)|undefined)?.()
    }
    this.drawn=[];this.text=[];this.hits.length=0;this.targets=[];this.records=[];this.runs.length=0;this.effective.clear();this.drawnBy.clear()
    const frame=this.instance.exports.frame as (w:number,h:number,n:number)=>number
    const rc=frame(width,height,wire.length)
    this.wire=new Uint8Array()
    this.stack()
    if(rc>=20)throw new UiMutationFailedError({mutationIndex:0,detail:'UI status '+rc})
    if(rc)throw new InvalidUiWireError({detail:'Wire status '+rc})
    return new TextEncoder().encode(`<svg width="${pixelWidth}" height="${pixelHeight}" viewBox="0 0 ${width} ${height}">${this.drawn.join('')}</svg>`)
  }
  hit(x:number,y:number){
    const id=(this.instance.exports.hit as (x:number,y:number)=>number)(x,y)
    return id<0?0:id
  }
  caption(){return this.text.join(' ')}
  // Inheritable style of a node from the previous frame's ancestors.
  private inherited(id:number){
    const out=new Map(this.node(id).props)
    for(let p=this.parents.get(id),depth=0;p!==undefined&&depth<256;p=this.parents.get(p),depth++){
      const props=this.nodes.get(p)?.props
      if(props)for(const key of inheritedKeys)if(!out.has(key)&&props.has(key))out.set(key,props.get(key)!)
    }
    return out
  }
}
