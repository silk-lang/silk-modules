// Loaded on the first edit. The native tree maps platform keys, IME and
// paste commands to beforeinput. This adapter edits the retained DOM.
(function (createElement, createText, selection, send, raw, textLeaves, editingHostOf) {
  let composing = null;
  let segmenter = null;
  function boundary(text, offset, forward) {
    if (typeof Intl?.Segmenter === "function") {
      segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
      const pieces = segmenter.segment(text);
      const entry = pieces.containing(forward ? offset : offset - 1);
      return entry ? entry.index + (forward ? entry.segment.length : 0) : offset;
    }
    const index = forward ? offset : offset - 1;
    const c = text.charCodeAt(index);
    return forward ? offset + (c >= 0xd800 && c < 0xdc00 ? 2 : 1)
                   : offset - (c >= 0xdc00 && c < 0xe000 ? 2 : 1);
  }
  function blockOf(host, node) {
    while (node && node !== host && node.parentNode !== host) node = node.parentNode;
    return node || host;
  }
  function position(n, offset) {
    if (n.nodeType === 3) return n;
    const point = n.childNodes[offset];
    const leaf = createText("");
    n.insertBefore(leaf, point || null);
    if (point?.localName === "br") point.remove();
    selection.collapse(leaf, 0);
    return leaf;
  }
  function removeRange() {
    if (selection.isCollapsed) return false;
    const pieces = selection.getRangeAt(0)._pieces();
    if (!pieces.length) return false;
    const head = pieces[0];
    for (const piece of pieces) {
      const n = piece.node;
      n.data = n.data.slice(0, piece.first) + n.data.slice(piece.last);
    }
    selection.collapse(head.node, head.first);
    return true;
  }
  function split(host, leaf, offset, lineBreak) {
    const parent = leaf.parentNode;
    const block = blockOf(host,leaf);
    const tail = leaf.data.slice(offset);
    leaf.data = leaf.data.slice(0,offset);
    if (lineBreak || block===host || block.nodeType===3) {
      const next = leaf.nextSibling;
      const br = createElement("br");
      parent.insertBefore(br,next);
      if (tail) {
        const last = createText(tail);
        parent.insertBefore(last,next);
        selection.collapse(last,0);
      } else selection.collapse(parent,parent.childNodes.indexOf(br)+1);
      return;
    }
    const right = createElement(block.localName);
    host.insertBefore(right,block.nextSibling);
    if (tail) right.appendChild(createText(tail));
    let child = leaf;
    while (child !== block) {
      while (child.nextSibling) right.appendChild(child.nextSibling);
      child = child.parentNode;
    }
    if (!right.childNodes.length) right.appendChild(createElement("br"));
    if (right.firstChild.nodeType === 3) selection.collapse(right.firstChild,0);
    else selection.collapse(right,0);
  }
  function move(host, key, extend) {
    const from = selection.focusNode;
    if (!from || !host.contains(from)) return false;
    const right = key==="ArrowRight", left = key==="ArrowLeft";
    const next = right || key==="ArrowDown";
    const offset = selection.focusOffset;
    let node = from, to = offset;
    if (key==="Home" || key==="End") to = key==="End" ? from.data.length : 0;
    else if (right || left) {
      if (from.nodeType!==3) return false;
      if (right ? offset < from.data.length : offset > 0) to = boundary(from.data,offset,right);
      else {
        const text = textLeaves(host);
        node = text[text.indexOf(from)+(right?1:-1)];
        if (!node) return false;
        to = right ? 0 : node.data.length;
      }
    } else if (key==="ArrowDown" || key==="ArrowUp") {
      const here = blockOf(host,from);
      const adjacent = next ? here.nextSibling : here.previousSibling;
      if (!adjacent) return false;
      node = textLeaves(adjacent)[0] || adjacent;
      to = node.nodeType===3 ? Math.min(offset,node.data.length) : 0;
    } else return false;
    if (extend) selection.extend(node,to);
    else selection.collapse(node,to);
    return true;
  }
  function edit(host, type, data, notify) {
    if (!selection.focusNode || !host.contains(selection.focusNode)) selection.collapse(host,0);
    const preedit = type==="insertCompositionText";
    const composition = preedit || (composing?.host===host && type==="insertText");
    if (composition) type="insertCompositionText";
    if (notify && send(host,"beforeinput",0,0,{inputType:type,data:data||null,cancelable:!composition,isComposing:preedit}) && !composition) return false;
    if (composition && composing?.host===host && host.contains(composing.node))
      selection.setBaseAndExtent(composing.node,composing.first,composing.node,composing.last);
    const backwards = type==="deleteContentBackward" || type==="deleteWordBackward";
    const deleting = backwards || type==="deleteContentForward" || type==="deleteWordForward" || type==="deleteByCut";
    const inserting = type==="insertText" || type==="insertFromPaste" || composition;
    if (!deleting && !inserting && type!=="insertParagraph" && type!=="insertLineBreak") return false;
    const removed = removeRange();
    const leaf = position(selection.focusNode,selection.focusOffset);
    let at = selection.focusOffset;
    if (deleting && !removed) {
      if (!move(host,backwards?"ArrowLeft":"ArrowRight",true)) return false;
      removeRange();
    } else if (inserting) {
      if (data.includes("  ") && !["pre","pre-wrap","break-spaces"].includes(raw(leaf.parentNode,"white-space")))
        data = data.replace(/  /g," \u00a0");
      leaf.data = leaf.data.slice(0,at)+data+leaf.data.slice(at);
      selection.collapse(leaf,at+data.length);
      composing = preedit ? {host,node:leaf,first:at,last:at+data.length} : null;
    } else if (!deleting) split(host,leaf,at,type==="insertLineBreak");
    if (notify) send(host,"input",0,0,{inputType:type,data:data||null,cancelable:false,isComposing:preedit});
    return true;
  }
  function command(name, value) {
    const host = editingHostOf(selection.focusNode);
    const type = {inserttext:"insertText",insertparagraph:"insertParagraph",insertlinebreak:"insertLineBreak",
      delete:"deleteContentBackward",forwarddelete:"deleteContentForward"}[String(name).toLowerCase()];
    return !!(type && host && edit(host,type,String(value),false));
  }
  return { edit, command, move };
})
