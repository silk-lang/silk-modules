// Port of css/src/task_bench_updates_workloads.original. Build the immutable
// source document and each edit sequence before the measurement starts.
export const scenes=['cards','article','rows','grid'];
const words='layout boxes flow into lines and every line of text breaks where the engine finds room for the next word while floats and flex items share the space they are given'.split(' ');
const sentence=(seed,n)=>Array.from({length:n},(_,i)=>words[(seed*7+i)%words.length]).join(' ');
const fonts=[15,13,26,40].map(s=>({
  fontSize:s,ascent:s*0.9,descent:s*0.25,xHeight:s/2,capHeight:s*0.7,lineGap:0,
  subscriptOffset:2,superscriptOffset:4,baselines:{alphabetic:s*0.9,ideographic:s*1.15,central:s*0.57,mathematical:s*0.6}
}));
const resize=({width,height},first)=>Array.from({length:40},(_,i)=>({viewport:{width:width-first-i,height}}));
const style=(nodes,node,a,b={})=>[a,b].map(patch=>({set:[{node,style:{...nodes[node].style,...patch}}]}));
const edit=(nodes,node,replacement)=>[replacement,nodes[node].text].map(text=>({set:[{node,text}]}));
export function comparison({nodes,viewport}) {
  const parents=new Set(nodes.map(n=>n.parent));
  const kinds={leaf:[],container:[]};
  for (let i=1;i<nodes.length;i++) kinds[parents.has(i)?'container':'leaf'].push(i);
  const changes={};
  for (const [kind,ids] of Object.entries(kinds)) {
    if (ids.length) changes[kind]=style(nodes,ids[Math.floor(ids.length/2)],{padding:3},{padding:1});
  }
  changes.resize=resize(viewport,1);
  return changes;
}

export function scene(name,small=false) {
  const nodes=[];
  const scenarios={unchanged:[{set:[]}]};
  const el=(parent,style)=>nodes.push({parent,style})-1;
  const text=(parent,text)=>nodes.push({parent,text})-1;
  const finish=width=>{
    const viewport={width,height:4000};
    scenarios.resize=resize(viewport,0);
    return {input:{nodes,fonts,viewport},scenarios};
  };
  if (name==='cards') {
    el(null,{display:'flex',flexWrap:'wrap',columnGap:16,rowGap:16,padding:20,lineHeight:1.5,fontKey:1,boxSizing:'border-box'});
    for (let i=0;i<(small?6:12);i++) {
      const box=el(0,{boxSizing:'border-box',display:'flex',flexDirection:'column',flexGrow:1,flexShrink:1,
        flexBasis:200,padding:18,border:1,rowGap:10,lineHeight:1.5,fontKey:1});
      text(el(box,{lineHeight:1.5,fontKey:2}),'Plan '+i);
      const price=el(box,{display:'flex',alignItems:'baseline',columnGap:6,lineHeight:1.5,fontKey:1});
      text(el(price,{lineHeight:1.1,fontKey:4}),String(i*9));
      text(el(price,{lineHeight:1.5,fontKey:2}),'per month');
      const paragraph=text(el(box,{lineHeight:1.5,fontKey:1}),sentence(i,18));
      const button=el(box,{marginTop:'auto',padding:10,textAlign:'center',lineHeight:1.5,fontKey:2});
      text(button,'Choose plan');
      if (i===5) {
        scenarios['leaf-style']=style(nodes,button,{padding:12});
        scenarios['card-style']=style(nodes,box,{flexBasis:260});
        scenarios['text-edit']=edit(nodes,paragraph,nodes[paragraph].text+' more');
      }
    }
    return finish(760);
  }
  if (name==='article') {
    el(null,{padding:24,lineHeight:1.6,fontKey:1});
    for (let section=0;section<(small?4:8);section++) {
      text(el(0,{lineHeight:1.15,marginBottom:12,fontKey:3}),'Section '+section);
      if (!section) el(0,{float:'left',width:140,height:110,marginRight:16,border:1});
      for (let i=section*4;i<section*4+4;i++) {
        const block=el(0,{marginBottom:12,lineHeight:1.6,fontKey:1});
        const source=text(block,sentence(i,60));
        if (i===13) {
          scenarios['leaf-style']=style(nodes,block,{marginBottom:20});
          scenarios['text-edit']=edit(nodes,source,nodes[source].text+' more');
          scenarios.font=style(nodes,block,{fontKey:2,lineHeight:1.3});
          scenarios.hide=style(nodes,block,{display:'none'});
        }
      }
    }
    return finish(680);
  }
  if (name==='rows') {
    const count=small?20:200;
    el(null,{padding:8,lineHeight:1.4,fontKey:1});
    for (let i=0;i<count;i++) {
      const row=el(0,{display:'flex',alignItems:'center',columnGap:8,padding:4,lineHeight:1.4,fontKey:1});
      text(el(row,{flexGrow:1,lineHeight:1.4,fontKey:1}),sentence(i,4));
      const source=text(el(row,{lineHeight:1.4,fontKey:2}),String(i*13));
      if (i===count/2) scenarios['text-edit']=edit(nodes,source,'99999');
    }
    return finish(600);
  }
  if (name!=='grid') throw Error('Unknown scene '+name);
  const columns=min=>[{repeat:{count:'auto-fit',tracks:[{minmax:[min,{fr:1}]}]}}];
  const count=small?12:200;
  el(null,{display:'grid',gridTemplateColumns:columns(160),gridAutoFlow:'row dense',
    columnGap:12,rowGap:12,padding:20,boxSizing:'border-box',lineHeight:1.4,fontKey:1});
  for (let i=0;i<count;i++) {
    const cell=el(0,{display:'grid',gridTemplateColumns:[{fr:1}],rowGap:4,padding:8,border:1,
      boxSizing:'border-box',lineHeight:1.4,fontKey:1});
    text(el(cell,{lineHeight:1.4,fontKey:2}),'Cell '+i);
    const source=text(el(cell,{lineHeight:1.4,fontKey:1}),sentence(i,8));
    if (i===count/2) {
      const original=nodes[source].text;
      scenarios['text-edit']=edit(nodes,source,'x'+original.slice(1));
      scenarios['text-grow']=edit(nodes,source,original+' '+sentence(count,40));
      scenarios['item-order']=style(nodes,cell,{order:-1});
      scenarios.placement=style(nodes,cell,{gridColumnStart:2,gridColumnEnd:{span:2},gridRowStart:1,gridRowEnd:{span:1}});
      scenarios.flow=style(nodes,0,{gridAutoFlow:'column dense'});
      scenarios.template=style(nodes,0,{gridTemplateColumns:columns(120)});
      scenarios.hide=style(nodes,cell,{display:'none'});
    }
  }
  return finish(720);
}
