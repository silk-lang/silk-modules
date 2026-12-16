import {InvalidUiWireError,UiMutationFailedError,type UiHitMirrorEntry} from '../generated/index.ts'

// Isolate slot IDs and style/hover state by instantiating the small retained
// Vel UI guest once per surface. Its draw records feed the SVG rasterizer.
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const keys=['color','background-color','font-size','font-weight','font-family','opacity','border-color','border-radius']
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
  private get memory(){return this.instance.exports.memory as WebAssembly.Memory}
  private node(id:number){
    let n=this.nodes.get(id)
    if(!n){n={text:'',rules:new Map(),props:new Map()};this.nodes.set(id,n)}
    return n
  }
  frame(width:number,height:number,wire:Uint8Array=new Uint8Array()){
    this.wire=wire
    this.drawn=[];this.text=[];this.hits.length=0
    const frame=this.instance.exports.frame as (w:number,h:number,n:number)=>number
    const rc=frame(width,height,wire.length)
    this.wire=new Uint8Array()
    if(rc>=20)throw new UiMutationFailedError({mutationIndex:0,detail:'UI status '+rc})
    if(rc)throw new InvalidUiWireError({detail:'Wire status '+rc})
    return new TextEncoder().encode(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${this.drawn.join('')}</svg>`)
  }
  hit(x:number,y:number){
    const id=(this.instance.exports.hit as (x:number,y:number)=>number)(x,y)
    return id<0?0:id
  }
  caption(){return this.text.join(' ')}
}
