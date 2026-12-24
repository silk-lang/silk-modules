// Adapt @silkui/core's numeric protocol to the embedded Silk UI realm.
{
  const ui = globalThis.__ui;
  const fonts = [], styles = [];
  const {style, clearStyle, destroy} = ui;
  ui.fontFamily = (id, name) => fonts[id - 65536] = name;

  // npm Look.set sends a delta. InlineStyles stores one complete declaration
  // block per state. Canonicalize through the native CSSOM after each patch.
  ui.style = (id, delta, state = 0) => {
    if (delta.includes("font-family:")) {
      delta = delta.replace(/(^|;)font-family:(\d+)(?=;|$)/g, (raw, prefix, font) =>
        fonts[font - 65536] ? prefix + "font-family:" + fonts[font - 65536] : raw);
    }
    const css = styles[id] ??= [];
    if (css[state]) delta = __silkUI(100, css[state] + ";" + delta);
    css[state] = delta;
    if (!state && ui.nodes) ui.nodes[id].style._text = delta;
    return style(id, delta, state);
  };
  ui.clearStyle = (id, state = 0) => {
    if (styles[id]) styles[id][state] = "";
    if (!state && ui.nodes) ui.nodes[id].style._text = "";
    return clearStyle(id, state);
  };
  ui.destroy = id => { styles[id] = undefined; return destroy(id); };

  let geometry = [];
  ui.setGeometry = data => geometry = data;
  ui.geometry = i => geometry[i] ?? 0;
  ui.rect = ui.rects = id => {
    geometry = ui.bounds?.[id] ?? [];
    return geometry.length ? 1 : 0;
  };
  ui.metrics = id => {
    const row = ui.bounds?.[id];
    if (!row) return 0;
    const [x,y,w,h,left,top,maxX,maxY] = row;
    geometry = [0,0,w,h,w+maxX,h+maxY,left,top,x,y,w,h];
    return geometry.length;
  };

  ui.send = (kind, target, x, y, e) => {
    const mods = e.shiftKey | e.ctrlKey << 1 | e.altKey << 2 | e.metaKey << 3;
    let a = e.button, b = e.detail, s = e.key, c = e.code;
    if (kind === 6) { a = e.deltaX; b = e.deltaY; }
    if (kind === 7 || kind === 8) a = +e.repeat;
    if (kind === 37) { s = e.value; c = e.inputType; }
    if (kind === 11) { s = e.value; c = e.inputType; x = e.selectionStart; y = e.selectionEnd; a = e.revision; }
    if (kind === 13) { x = e.left; y = e.top; a = e.width; b = e.height; }
    const prevented = ui.dispatch(kind, target, x, y, mods, a, b, s, c);
    ui.flush();
    return !!prevented;
  };
}
{
  const {attribute} = __ui;
  __ui.attribute = (id, name, value, max, current) => {
    if (name === "valueRange") {
      attribute(id, "aria-valuemin", String(value));
      attribute(id, "aria-valuemax", String(max));
      return attribute(id, "aria-valuenow", current < value ? null : String(current));
    }
    return attribute(id, name, value);
  };
}
{
  // Keep the numeric npm protocol and the host CSS selector graph in sync.
  const ui = __ui, nodes = ui.nodes = [];
  const {create, append, insertBefore, remove, destroy, root, setText, attribute} = ui;
  let rootId = 0;
  ui.create = (id, kind) => {
    const node = nodes[id] = {
      _id: id, _attrs: Object.create(null), nodeType: kind === 1 ? 3 : 1,
      parentNode: null, childNodes: [], style: {_text: ""}, _sheets: [],
      localName: ["box","#text","input","img","svg","canvas"][kind],
    };
    return create(id,kind,node);
  };
  ui.root = id => { rootId = id; return root(id); };
  function detach(node) {
    if (!node?.parentNode) return;
    const siblings = node.parentNode.childNodes;
    siblings.splice(siblings.indexOf(node),1);
    node.parentNode = null;
  }
  function insert(parent, id, before) {
    const child = nodes[id], node = nodes[parent];
    detach(child);
    child.parentNode = node;
    const at = before ? node.childNodes.indexOf(nodes[before]) : -1;
    if (at < 0) node.childNodes.push(child);
    else node.childNodes.splice(at,0,child);
  }
  ui.append = (parent,id) => { insert(parent,id); return append(parent,id); };
  ui.insertBefore = (parent,id,before) => { insert(parent,id,before); return insertBefore(parent,id,before); };
  ui.remove = id => { detach(nodes[id]); return remove(id); };
  ui.destroy = id => { detach(nodes[id]); nodes[id] = undefined; return destroy(id); };
  ui.setText = (id,text) => { nodes[id].text = text; return setText(id,text); };
  ui.attribute = (id,key,value,max,current) => {
    const node = nodes[id];
    if (key === "element") node.localName = value;
    else if (value == null) delete node._attrs[key];
    else node._attrs[key] = String(value);
    return attribute(id,key,value,max,current);
  };
  ui.query = (mode,id,selector) => {
    const scope = nodes[id];
    if (!scope) return 0;
    const matches = node => __silkUI(106,node,selector,scope);
    try {
      if (!mode) return +matches(scope);
      if (mode === 1) {
        for (let n = scope; n; n = n.parentNode) if (matches(n)) return n._id;
        return 0;
      }
      const ids = [], pending = [...scope.childNodes].reverse();
      while (pending.length) {
        const node = pending.pop();
        if (node.nodeType !== 1) continue;
        if (matches(node)) {
          if (mode === 2) return node._id;
          ids.push(node._id);
        }
        for (let i=node.childNodes.length-1;i>=0;i--) pending.push(node.childNodes[i]);
      }
      return mode === 3 ? ids.join(",") : 0;
    } catch (e) {
      if (e.name === "SyntaxError") return -1;
      throw e;
    }
  };
  ui.computed = (id,name) => nodes[id] && __silkUI(112,nodes[id],name,1040,720);
  const sheets = new Map();
  ui.compileStyleSheet = source => __silkUI(108,String(source));
  ui.styleSheet = (action,id,bytes) => {
    if (!action) return;
    if (action === 3) sheets.delete(id);
    else {
      // Sheets from the original Silk plugin convert once to VCS1.
      const head = typeof bytes === "string" ? bytes.slice(0,7) : String.fromCharCode(...bytes.subarray(0,7));
      if (head === "SILKCSS" || head === "SILKSHT") bytes = __silkUI(119,bytes,true);
      sheets.set(id,{_text:bytes});
    }
    if (rootId) {
      nodes[rootId]._sheets = [...sheets.values()];
      ui.restyle(rootId);
    }
  };
  const assets = new Map();
  ui.defineIcon = ui.load = (id,source) => assets.set(id,source);
  ui.release = id => assets.delete(id);
  ui.source = (id,key) => ui.attribute(id,"src",assets.get(key));
  function svg(id) {
    return nodes[id].svg ??= [{name:"svg", attributes:{}, children:[]}];
  }
  ui.svgInsert = (id,key,name,parent,before) => {
    const document = svg(id), node = document[key] = {name,parent,attributes:{},children:[]};
    const children = document[parent].children, at = children.indexOf(before);
    if (at < 0) children.push(key);
    else children.splice(at,0,key);
  };
  ui.svgAttribute = (id,key,name,value) => {
    const attrs = svg(id)[key].attributes;
    if (value == null) delete attrs[name];
    else attrs[name] = String(value);
  };
  ui.svgRemove = (id,key) => {
    const document = svg(id);
    if (!key) { delete nodes[id].svg; return; }
    const children = document[document[key].parent].children;
    children.splice(children.indexOf(key),1);
    delete document[key];
  };
}
{
  const ui = __ui, nodes = ui.nodes;
  let selection = [];
  ui.setSelection = (a,i,b,j) => {
    const backward = a === b && j < i;
    ui.selectionData = selection = !a || !b ? [] : backward ? [a,i,b,j,b,j,a,i] : [a,i,b,j,a,i,b,j];
  };
  ui.selection = () => { ui.setGeometry(selection); return selection.length ? 1 : 0; };
  function locate(x,y,text) {
    let best = Infinity, found = 0;
    for (let id=1; id<nodes.length; id++) {
      const row = ui.bounds?.[id];
      if (!row || !nodes[id] || (text && !nodes[id].text)) continue;
      const [left,top,w,h] = row;
      if (!(w>0 && h>0)) continue;
      const distance = Math.max(0,top-y,y-top-h)*10000 + Math.max(0,left-x,x-left-w);
      if (distance <= best) { found = id; best = distance; }
    }
    return text || best === 0 ? found : 0;
  }
  ui.hit = (x,y) => {
    const node = nodes[locate(x,y,false)];
    return (node?.nodeType === 3 ? node.parentNode : node)?._id ?? 0;
  };
  ui.caret = (x,y) => {
    const id = locate(x,y,true);
    if (!id) return 0;
    const row = ui.bounds[id], edges = row[8];
    if (!edges) return 0;
    let offset = 0;
    while (offset+1 < edges.length && row[0]+(edges[offset]+edges[offset+1])/2 < x) offset++;
    ui.setGeometry([id,offset,row[0]+edges[offset],row[1],1,row[3]]);
    return 1;
  };
  ui.rangeRects = (a,i,b,j) => {
    const row = ui.bounds?.[a];
    if (!row) return 0;
    const [x,y,w,h] = row, edges = row[8];
    const start = edges?.[i] ?? 0;
    const end = a === b ? edges?.[j] ?? w : w;
    ui.setGeometry([x+Math.min(start,end),y,Math.abs(end-start),h]);
    return 1;
  };
  ui.lineStep = (id,offset,forward,boundary) => {
    const row = ui.bounds?.[id];
    if (!row || !nodes[id]?.text) return 0;
    if (boundary) {
      ui.setGeometry([id,forward ? nodes[id].text.length : 0]);
      return 1;
    }
    const [x,y,w,h] = row;
    return ui.caret(x+(row[8]?.[offset] ?? 0),forward ? y+h+1 : y-1);
  };
}
globalThis.__nativeRange = (a,i,b,j) => {
  __ui.setSelection(a,i,b,j);
  __ui.dispatch(27,a,0);
  __ui.flush();
};
