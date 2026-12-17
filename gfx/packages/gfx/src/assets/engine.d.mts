export class EngineHost {
  constructor(options?:object)
  bindings(): WebAssembly.Imports
  attach(instance:WebAssembly.Instance):void
  gen:number
  code:number
  meshKey:string
  bounds:Float32Array
  image:Uint8Array
  feature:string
  hit:Uint32Array
  counts:Uint32Array
  outline:Float32Array
  layers:Array<{key:string,matrix:Float32Array}>
  table:Map<unknown,string>
  device: GPUDevice
  drop(key:string):void
  output(op:number,pointer:number,length:number):void
  surface(key:string,w:number,h:number,data:Uint8Array):void
  upload(key:string,bytes:Uint8Array,usage:number):void
  idle():Promise<void>
  sparse:readonly unknown[]
  studioWasm?:Uint8Array
  studio?:object
  cpu:Record<string,Uint8Array>
  job?:{packet:Uint8Array,retained:boolean,count:number,textMask:number,
    planes:Array<{key:string,slot:number,model:ArrayLike<number>,halfWidth:number,halfHeight:number,opacity:number,doubleSided:boolean}>,
    overlays:string[]}
}
