// Capture native constructors before the optional Silk core shim installs its
// globals. No app-provided element is attached to the document.
const nativeCss = globalThis.CSS;
const NativeSheet = globalThis.CSSStyleSheet;
const style = globalThis.document?.createElement('div').style;
const canvas = globalThis.document?.createElement('canvas').getContext('2d');

export function declarations(text) {
  const values = Object.create(null);
  if (style) {
    style.cssText = text;
    for (let i=0;i<style.length;i++) {
      const key = style.item(i);
      values[key] = style.getPropertyValue(key);
    }
    for (const key of ['border-width','border-color','border-radius','overflow']) {
      const value = style.getPropertyValue(key);
      if (value) values[key] = value;
    }
  } else {
    // The dependency-free Node harness exercises the wire without a DOM.
    for (const part of text.split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) values[part.slice(0,colon).trim()] = part.slice(colon+1).trim();
    }
  }
  return values;
}

function declaration(op, text, key, value, priority) {
  if (style) {
    style.cssText = text;
    if (op === 101) return style.length;
    if (op === 102) return style.item(key);
    if (op === 103) return style.getPropertyValue(key);
    if (op === 104) return style.getPropertyPriority(key);
    if (op === 105) style.setProperty(key, value, priority || '');
    return style.cssText;
  }
  const map = declarations(text);
  if (op === 101) return Object.keys(map).length;
  if (op === 102) return Object.keys(map)[key] || '';
  if (op === 103) return map[key]?.replace(/\s*!important$/,'') || '';
  if (op === 104) return map[key]?.endsWith('!important') ? 'important' : '';
  if (op === 105) {
    if (value === '') delete map[key];
    else map[key] = value + (priority ? ' !' + priority : '');
  }
  return Object.entries(map).map(([name,value]) => name + ':' + value).join(';');
}

function matches(host,node,selector,scope) {
  if (!globalThis.document) return selector === node.localName || selector === '#' + node.id;
  let top = node;
  while (top.parentNode) top = top.parentNode;
  // Construct an inert selector tree once per revision. The isolated
  // document has no browsing context or custom element registry.
  if (host.selectorTree?.revision !== host.revision || host.selectorTree.root !== top) {
    const doc = document.implementation.createHTMLDocument();
    const mirror = new WeakMap();
    function build(it) {
      if (it.nodeType === 3) return doc.createTextNode(it.data);
      const element = doc.createElement(it.localName);
      for (const [name,val] of Object.entries(it._attrs)) {
        if (/^[A-Za-z_][\w:.-]*$/.test(name)) element.setAttribute(name,val);
      }
      mirror.set(it,element);
      for (const child of it.childNodes) element.append(build(child));
      return element;
    }
    build(top);
    host.selectorTree = {root:top,revision:host.revision,mirror};
  }
  const mirror = host.selectorTree.mirror;
  const candidate = mirror.get(node);
  if (!candidate) return false;
  if (scope && scope !== node && selector.includes(':scope')) {
    return Array.from(mirror.get(scope).querySelectorAll(selector)).includes(candidate);
  }
  return candidate.matches(selector);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
export function cssHost(host) {
  return (op,a,b,c,d,e) => {
    if (op >= 100 && op <= 105) return declaration(op,a,b,c,d);
    if (op === 106) return matches(host,a,b,c);
    if (op === 107) return !!(b === undefined ? nativeCss?.supports(a) : nativeCss?.supports(a,b));
    if (op >= 108 && op <= 111) {
      const sheet = new NativeSheet();
      sheet.replaceSync(a);
      if (op === 109) sheet.insertRule(c,b);
      if (op === 110) sheet.deleteRule(b);
      if (op === 111) return Array.from(sheet.cssRules, r => ({selectorText:r.selectorText, body:r.style?.cssText}));
      return Array.from(sheet.cssRules, r => r.cssText).join('\n');
    }
    if (op === 112) {
      if (host.calls.length) host.frame(undefined,undefined,false);
      if (!b || !host.nodes.has(a.nodeId)) return '';
      const property = host.guest.property;
      const buffer = new Uint8Array(host.guest.memory.buffer,property(0,0),16384);
      const {read,written} = encoder.encodeInto(b,buffer);
      if (read !== b.length) return '';
      const length = property(host.slot(a.nodeId),written);
      return decoder.decode(buffer.subarray(0,length));
    }
    if (op === 113 && canvas) {
      canvas.fillStyle = a;
      const color = canvas.fillStyle;
      if (color[0] === '#') return parseInt(color.slice(1)+'ff',16);
    }
    if (op === 114) {
      const n = parseFloat(a);
      if (!Number.isFinite(n)) return undefined;
      return n * (a.endsWith('rem') ? 16 : a.endsWith('em') ? b : a.endsWith('vw') ? c/100 : a.endsWith('vh') ? d/100 : a.endsWith('%') ? e/100 : a.endsWith('pt') ? 4/3 : 1);
    }
    if (op === 115) return host.calls.length ? host.frame(undefined,undefined,false) : host.boxes;
    if (op === 116) return host.revision;
  };
}
