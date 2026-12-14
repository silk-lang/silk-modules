import { createBox, mount, DOMRect } from "@silkui/core";

function check(label, actual, expected) {
  if (actual !== expected) throw new Error(label + ": got " + actual + ", want " + expected);
}
function fails(label, f) {
  let failed = false;
  try { f(); } catch (e) { failed = e instanceof TypeError; }
  check(label,failed,true);
}
const reverse = new DOMRect(30,40,-20,-10);
check("negative width", reverse.left, 10);
check("negative height", reverse.bottom, 40);
check("serialization", reverse.toJSON().right, 30);

const outer = mount(createBox({
  display:"block",width:"200px",height:"120px",position:"relative",overflow:"auto"
}));
const port = createBox({
  display:"block",width:"100px",height:"60px",position:"relative",overflow:"auto",
  border:"2px solid red",scrollPadding:"5px"
});
const item = createBox({width:"250px",height:"20px",scrollMargin:"3px"});
port.append(createBox({height:"90px"}),item,createBox({height:"90px"}));
outer.append(createBox({height:"200px"}),port,createBox({height:"180px"}));
check("rect list", item.getClientRects().item(0).height, 20);
check("outside list", item.getClientRects().item(1), null);
check("positioned parent", item.offsetParent, port);
check("scrolling parent", item.scrollParent, port);
check("padding coordinates", item.offsetLeft, 0);
check("unscrolled top", item.offsetTop, 90);
check("port border", port.clientLeft, 2);
check("port padding size", port.clientHeight, 60);
check("port layout width", port.offsetWidth, 104);
fails("bad behavior", () => port.scrollBy({top:1,behavior:"fast"}));
fails("bad inline", () => item.scrollIntoView({inline:"outside"}));
port.scrollTo({left:25});
port.scrollBy({top:8});
check("object preserves horizontal", port.scrollLeft, 25);
port.scrollTo({left:Infinity});
check("object preserves vertical", port.scrollTop, 8);
check("non-finite offset", port.scrollLeft, 0);
item.scrollIntoView({container:"nearest",inline:"end"});
check("margin plus padding", port.scrollTop, 82);
check("nearest container", outer.scrollTop, 0);
check("horizontal end", port.scrollLeft, 150);
item.scrollIntoViewIfNeeded(false);
check("already visible", port.scrollTop, 82);
item.scrollIntoView(false);
check("boolean end", port.scrollTop, 58);
check("nested reveal", outer.scrollTop, 137);
check("unscrolled top remains", item.offsetTop, 90);
check("unscrolled port remains", port.offsetTop, 200);
port.scroll({top:0});
item.scrollIntoView({behavior:"smooth",container:"nearest"});
check("smooth waits", port.scrollTop, 0);
globalThis.scrollStep = step => {
  if (step === 0) {
    check("middle of scroll", port.scrollTop, 41);
  } else if (step === 1) {
    check("finished", port.scrollTop, 82);
    port.scrollTo({top:0,behavior:"smooth"});
    port.scrollTo({top:10,behavior:"instant"});
  } else {
    check("superseded motion stopped", port.scrollTop, 10);
    globalThis.scrollChecked = true;
  }
};
