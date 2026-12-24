// Port of css/src/task_bench_workloads.original. Generate outside the measured
// process. Keep the integer-seeded MT19937 stream for frozen random shapes.
const block=(extra={})=>({display:'block',boxSizing:'border-box',...extra});
const flex=(extra={})=>({display:'flex',boxSizing:'border-box',flexDirection:'row',flexWrap:'nowrap',flexShrink:1,...extra});
const measured=(minWidth,maxWidth,height)=>({minWidth,maxWidth,height});
function mt(seed) {
  const x=new Uint32Array(624);
  let i=1;
  x[0]=19650218;
  const mix=k=>Math.imul(x[i-1]^x[i-1]>>>30,k);
  for (;i<624;i++) x[i]=mix(1812433253)+i;
  i=1;
  for (let k=0;k<624;k++) {
    x[i]=(x[i]^mix(1664525))+seed;
    if (++i>=624) {x[0]=x[623];i=1;}
  }
  for (let k=0;k<623;k++) {
    x[i]=(x[i]^mix(1566083941))-i;
    if (++i>=624) {x[0]=x[623];i=1;}
  }
  x[0]=2147483648;i=624;
  function word() {
    if (i===624) {
      for (let j=0;j<624;j++) {
        const bits=x[j]&0x80000000|x[(j+1)%624]&0x7fffffff;
        x[j]=x[(j+397)%624]^bits>>>1^(bits&1?2567483615:0);
      }
      i=0;
    }
    let y=x[i++];
    y^=y>>>11;y^=y<<7&2636928640;y^=y<<15&4022730752;
    return y^y>>>18;
  }
  return ()=>((word()>>>5)*67108864+(word()>>>6))/9007199254740992;
}
export const names=['deep-random-1k','deep-random-10k','deep-random-100k','block-stack-10k',
  'flex-grow-1k','flex-wrap-10k','measured-wrap-1k','nested-chain-200','app-cards-500',
  'grid-fixed','grid-fr','grid-intrinsic','grid-nested','grid-auto-placement','grid-areas-shell'];
export function workload(name) {
  const nodes=[];
  const add=(parent,style,measure)=>nodes.push({parent,style,measure})-1;
  const viewport={width:1000,height:800};
  if (name.startsWith('grid-')) viewport.width=gridWorkload(name,add);
  else if (name.startsWith('deep-random')) {
    const seed=names.indexOf(name)+1;
    const random=mt(seed);
    function dimension() {
      const roll=random();
      return roll<0.2?'auto':roll<0.8?Math.round(random()*50000)/100:{percent:Math.round(random()*10000)/10000};
    }
    for (let i=0;i<10**(seed+2);i++)
      add(i===0?null:Math.floor((i-1)/10),flex({width:dimension(),height:dimension()}));
  } else if (name==='nested-chain-200') {
    add(null,block({width:800}));
    for (let i=1;i<200;i++) add(i-1,i%2?block({padding:1}):flex({flexDirection:'column',padding:1}));
    add(199,block({height:10}));
  } else if (name==='app-cards-500') {
    viewport.width=1200;
    add(null,block({width:1200,padding:8}));
    let row;
    for (let i=0;i<500;i++) {
      if (i%4===0) row=add(0,flex({columnGap:8,marginBottom:8,alignItems:'stretch'}));
      const body=add(row,flex({flexDirection:'column',flexGrow:1,flexBasis:0,minWidth:0,padding:6,border:1,rowGap:4}));
      const header=add(body,flex({alignItems:'center',columnGap:6}));
      add(header,flex({width:32,height:32,flexShrink:0}));
      add(header,flex({flexGrow:1}),measured(40,160+i%50,16));
      add(body,flex(),measured(60,900+i%200,48));
      const footer=add(body,flex({justifyContent:'flex-end',columnGap:4}));
      for (let b=0;b<3;b++) add(footer,flex({width:48,height:24,flexShrink:0}));
    }
  } else {
    add(null,name==='block-stack-10k'?block({width:600}):
      name==='flex-wrap-10k'?flex({width:500,flexWrap:'wrap',rowGap:2,columnGap:3}):
      name==='measured-wrap-1k'?flex({width:1000,flexWrap:'wrap'}):flex({width:1000}));
    const count=name.endsWith('-10k')?10000:1000;
    for (let i=0;i<count;i++) {
      if (name==='block-stack-10k') add(0,block({height:10+i%7,padding:1}));
      else if (name==='flex-grow-1k') add(0,flex({flexGrow:1+i%3,flexBasis:0,height:20,minWidth:0}));
      else if (name==='flex-wrap-10k') add(0,flex({width:20+i%17,height:10+i%5,flexShrink:0}));
      else if (name==='measured-wrap-1k') add(0,flex(),measured(20+i%11,60+i%37,20));
      else throw Error('Unsupported workload '+name);
    }
  }
  return {nodes,viewport};
}
export function updates({nodes,viewport}) {
  const node=Math.floor(nodes.length/2);
  const style=nodes[node].style;
  const step=patch=>({set:[{node,style:{...style,...patch}}]});
  return {
    'no-change':[{}],
    'leaf-style':[step({marginBottom:20}),step({})],
    'hide':[step({display:'none'}),step({})],
    'resize':Array.from({length:40},(_,i)=>({viewport:{...viewport,width:viewport.width-i}}))
  };
}

// Fixed, flexible and intrinsic tracks use the same placement sequence
// with the explicit line syntax and measurements of the upstream tasks.
function gridWorkload(name,add) {
  const grid=extra=>({display:'grid',boxSizing:'border-box',gridAutoFlow:'row',justifyItems:'stretch',alignItems:'start',...extra});
  const wrap=(minimum,maximum,height)=>({...measured(minimum,maximum,height),wrap:true});
  const fraction={minmax:[0,{fr:1}]};
  if (name==='grid-auto-placement') {
    const width=516;
    add(null,block({width}));
    for (const gridAutoFlow of ['row','row dense']) {
      const root=add(0,grid({width,gridAutoFlow,gridTemplateColumns:Array(10).fill(48),gridTemplateRows:[24],
        gridAutoRows:[24,32,40],columnGap:4,rowGap:2,justifyContent:'start',alignContent:'start',justifyItems:'start'}));
      for (let i=0;i<5000;i++) add(root,block({width:24,height:12,gridColumnStart:'auto',gridRowStart:'auto',
        gridColumnEnd:{span:[3,3,3,2,1][i%5]},gridRowEnd:{span:i%7===0?2:1}}));
    }
    return width;
  }
  if (name==='grid-nested') {
    const width=1272;
    add(null,grid({width,gridAutoRows:'auto',columnGap:8,rowGap:8,alignItems:'stretch',gridTemplateColumns:Array(10).fill(fraction)}));
    for (let i=0;i<1000;i++) {
      const card=add(0,grid({gridTemplateColumns:['min-content',{fitContent:48},fraction],gridAutoRows:'auto',
        columnGap:4,gridColumnStart:i%10+1,gridRowStart:Math.floor(i/10)+1}));
      for (let col=1;col<=2;col++) add(card,block({gridRowStart:1,gridColumnStart:col}),wrap(8,col===1?80+i%21:48,8));
      const nested=add(card,grid({minWidth:0,gridColumnStart:3,gridRowStart:1,gridTemplateColumns:['auto',fraction],gridAutoRows:'auto'}));
      for (let col=1;col<=2;col++) add(nested,block({gridRowStart:1,minWidth:0,gridColumnStart:col}),wrap(8,col===1?32:64+i%17,12));
    }
    return width;
  }
  if (name==='grid-areas-shell') {
    const width=1200;
    add(null,grid({width,padding:12,gridTemplateAreas:[['header','header'],['nav','main'],['footer','footer']],
      gridTemplateColumns:[200,fraction],gridTemplateRows:[64,'auto',32],columnGap:12,rowGap:12,alignItems:'stretch'}));
    const area=(kind,label,style)=>add(0,kind({...style,gridColumnStart:label,gridColumnEnd:label,gridRowStart:label,gridRowEnd:label}));
    const header=area(flex,'header',{columnGap:12,alignItems:'center'});
    add(header,block({width:120,height:32,flexShrink:0}));
    add(header,block({flexGrow:1,minWidth:0}),wrap(40,420,20));
    add(header,block({width:64,height:24,flexShrink:0}));
    const nav=area(flex,'nav',{flexDirection:'column',rowGap:4,alignItems:'stretch',justifyContent:'flex-start',alignSelf:'start'});
    for (let i=0;i<24;i++) add(nav,block({padding:4,flexShrink:0}),wrap(24,120+i%9*12,16));
    const main=area(block,'main',{minWidth:0});
    let row;
    for (let i=0;i<500;i++) {
      if (i%4===0) row=add(main,flex({columnGap:8,marginBottom:8,alignItems:'stretch'}));
      const body=add(row,block({flexGrow:1,flexBasis:0,minWidth:0,padding:8,border:1}));
      const title=add(body,flex({columnGap:6,alignItems:'center',marginBottom:6}));
      add(title,block({width:24,height:24,flexShrink:0}));
      add(title,block({flexGrow:1,minWidth:0}),wrap(24,100+i%41,16));
      add(body,block({minWidth:0,marginBottom:6}),wrap(32,360+i%181,12));
      const actions=add(body,flex({columnGap:4,justifyContent:'flex-end'}));
      for (let j=0;j<2;j++) add(actions,block({width:48,height:24,flexShrink:0}));
    }
    const footer=area(flex,'footer',{justifyContent:'flex-end',alignItems:'center'});
    add(footer,block({width:180,height:16}));
    return width;
  }
  const fixed=name==='grid-fixed', fr=name==='grid-fr', intrinsic=name==='grid-intrinsic';
  if (!fixed&&!fr&&!intrinsic) throw Error('Unknown grid workload '+name);
  const width=fixed?1334:fr?1254:1800;
  const pattern=fixed?[64,96,128,160,192]:fr?[fraction,{fr:2},{fr:3},{fr:4},{fr:5}]:
    ['min-content','max-content',{fitContent:120},{minmax:[40,'max-content']},'auto'];
  add(null,grid({width,columnGap:6,rowGap:4,gridTemplateColumns:[...pattern,...pattern],
    ...fixed?{gridTemplateRows:Array(1000).fill(160),gridAutoRows:160,alignItems:'stretch'}:{gridAutoRows:fr?['auto']:'auto'}}));
  for (let i=0;i<10000;i++) {
    const row=Math.floor(i/10),col=i%10;
    const leaf=block({gridColumnStart:col+1,gridColumnEnd:{span:intrinsic&&i%17===0&&col<9?2:1},
      gridRowStart:row+1,gridRowEnd:row+2});
    if (!intrinsic) leaf.minWidth=0;
    if (fixed) leaf.alignSelf=['start','end','center','stretch'][i%4];
    if (fr) Object.assign(leaf,{gridColumnStart:{line:col+1},gridColumnEnd:col+2,gridRowEnd:{span:1}});
    add(0,leaf,wrap(intrinsic?16+i%17:16,fixed?420+i%181:fr?720+i%241:120+i%181,12));
  }
  return width;
}
