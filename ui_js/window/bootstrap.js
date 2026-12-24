// The entry module can read geometry synchronously. Install build-time
// styles before evaluating it, including for consumers of the raw bridge.
{
  const ui = globalThis.__ui;
  const call = globalThis.__silkUI;
  ui.documentInput = function(a,i,b,j) {
    ui.documentActive = true;
    ui.documentRange = [a,i,b,j];
  };
  ui.rect = function (id) {
    const row = call(115, innerWidth, innerHeight)[id];
    return row && { x: row[0], y: row[1], width: row[2], height: row[3] };
  };
  const sheets = call(2013);
  if (sheets && sheets.length) {
    const nodes = [];
    const create = ui.create;
    const attribute = ui.attribute;
    const style = ui.style;
    const root = ui.root;
    const append = ui.append;
    const detach = child => {
      if (child && child.parentNode) {
        const parent = child.parentNode;
        parent.childNodes = parent.childNodes.filter(n => n !== child);
        child.parentNode = null;
      }
    };
    ui.create = function (id, kind, node) {
      if (!node) {
        const localName = ["div", "#text", "input", "img", "svg", "canvas"][kind] || "div";
        node = { _raw: true, _id: id, _attrs: {}, localName, nodeType: kind === 1 ? 3 : 1,
                 childNodes: [], parentNode: null, style: { _text: "" }, _sheets: [] };
      }
      nodes[id] = node;
      return create(id, kind, node);
    };
    ui.attribute = function (id, name, value) {
      const node = nodes[id];
      if (node && node._raw) {
        if (value == null) delete node._attrs[name];
        else node._attrs[name] = String(value);
      }
      return attribute(id, name, value);
    };
    ui.style = function (id, value, state) {
      const node = nodes[id];
      if (node && node._raw && !state) node.style._text = value;
      return style(id, value, state);
    };
    ui.append = function (id, child) {
      const node = nodes[id];
      const row = nodes[child];
      if (node && node._raw && row) {
        detach(row);
        node.childNodes.push(row);
        row.parentNode = node;
      }
      return append(id, child);
    };
    const remove = ui.remove;
    const destroy = ui.destroy;
    const insertBefore = ui.insertBefore;
    ui.remove = function (id) {
      if (nodes[id] && nodes[id]._raw) detach(nodes[id]);
      return remove(id);
    };
    ui.destroy = function (id) {
      if (nodes[id] && nodes[id]._raw) detach(nodes[id]);
      nodes[id] = null;
      return destroy(id);
    };
    ui.insertBefore = function (id, child, before) {
      const node = nodes[id];
      const row = nodes[child];
      if (node && node._raw && row && child !== before) {
        detach(row);
        const index = node.childNodes.indexOf(nodes[before]);
        if (index < 0) node.childNodes.push(row);
        else node.childNodes.splice(index, 0, row);
        row.parentNode = node;
      }
      return insertBefore(id, child, before);
    };
    ui.root = function (id) {
      const node = nodes[id];
      if (node) {
        node._buildSheets = sheets;
        ui.restyle(id);
      }
      return root(id);
    };
  }
}
