// Port of css/src/task_bench_workloads.silk. Generate outside the measured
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
  'flex-grow-1k','flex-wrap-10k','measured-wrap-1k','nested-chain-200','app-cards-500'];
export function workload(name) {
  const nodes=[];
  const add=(parent,style,measure)=>nodes.push({parent,style,measure})-1;
  const viewport={width:1000,height:800};
  if (name.startsWith('deep-random')) {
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
