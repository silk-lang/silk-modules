import {InvalidUiWireError,UiMutationFailedError,type UiHitMirrorEntry} from '../generated/index.ts'

// Isolate slot IDs and style/hover state by instantiating the small retained
// Vel UI guest once per surface. Its draw records feed the SVG rasterizer.
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const keys=['color','background-color','font-size','font-weight','font-family','opacity','border-color','border-radius']

// The checked pass of lib/gfx/modules/motion/src/ui_wire.silk. It rejects a
// malformed batch before any mutation, then rewrites the operations the
// Vel UI guest reads differently: font families are kept by the host, raw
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
  props:Map<string,string>
  rules:Map<number,string>
  surface?:{id:number;width:number;height:number;opaque:boolean}
}
interface Keyframe {offset:number;declarations:string}
export class VelUi {
  private nodes=new Map<number,Node>()
  private instance:WebAssembly.Instance
  private wire:Uint8Array=new Uint8Array()
  private drawn:string[]=[]
  private pending:Keyframe[]=[]
  private keyframes=new Map<string,Keyframe[]>()
  private text:string[]=[]
  readonly hits:UiHitMirrorEntry[]=[]
  constructor(module:WebAssembly.Module){
    const read=(p:number,n:number)=>new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(this.memory.buffer,p,n))
    this.instance=new WebAssembly.Instance(module,{env:{
      sqrt:Math.sqrt,cbrt:Math.cbrt,sin:Math.sin,cos:Math.cos,floor:Math.floor,atan2:Math.atan2,pow:Math.pow,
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
      silkui_text:(id:number,p:number,n:number)=>{this.node(id).text=read(p,n);return 0},
      silkui_property:(id:number,key:number,p:number,n:number)=>{
        const props=this.node(id).props
        if(n)props.set(keys[key]!,read(p,n))
        else props.delete(keys[key]!)
      },
      silkui_style:(id:number,state:number,p:number,n:number)=>{this.node(id).rules.set(state,read(p,n))},
      silkui_measure:(id:number,size:number)=>[...this.node(id).text].length*size*0.55,
      silkui_draw:(id:number,kind:number,parent:number,state:number,x:number,y:number,w:number,h:number)=>{
        this.hits.push({nodeId:id,minX:x,minY:y,maxX:x+w,maxY:y+h,ambiguous:false})
        const node=this.node(id)
        const props=new Map(node.props)
        for(const [bit,s] of node.rules)if(!bit||(bit&state)){
          for(const decl of s.split(';')){
            const at=decl.indexOf(':')
            if(at>0)props.set(decl.slice(0,at).trim(),decl.slice(at+1).trim())
          }
        }
        const bg=props.get('background-color')||props.get('background')
        if(bg)this.drawn.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${parseFloat(props.get('border-radius')??'')||0}" fill="${xml(bg)}"/>`)
        if(node.text){
          const size=parseFloat(props.get('font-size')??'')||16
          this.drawn.push(`<text x="${x}" y="${y+size}" font-size="${size}" fill="${xml(props.get('color')||'black')}">${xml(node.text)}</text>`)
          this.text.push(node.text)
        }
      },
    }})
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
    this.drawn=[];this.text=[];this.hits.length=0
    const frame=this.instance.exports.frame as (w:number,h:number,n:number)=>number
    const rc=frame(width,height,wire.length)
    this.wire=new Uint8Array()
    if(rc>=20)throw new UiMutationFailedError({mutationIndex:0,detail:'UI status '+rc})
    if(rc)throw new InvalidUiWireError({detail:'Wire status '+rc})
    return new TextEncoder().encode(`<svg width="${pixelWidth}" height="${pixelHeight}" viewBox="0 0 ${width} ${height}">${this.drawn.join('')}</svg>`)
  }
  hit(x:number,y:number){
    const id=(this.instance.exports.hit as (x:number,y:number)=>number)(x,y)
    return id<0?0:id
  }
  caption(){return this.text.join(' ')}
}
