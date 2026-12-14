import {
  createBox, mount, CSSStyleSheet, IntersectionObserver, IntersectionObserverEntry, ResizeObserver, ResizeObserverEntry
} from "@silkui/core";

function check(label, actual, expected) {
  if (actual !== expected) throw new Error(label + ": got " + actual + ", want " + expected);
}
function fails(label, f, constructor) {
  let ok = false;
  try { f(); } catch (e) { ok = e instanceof constructor; }
  check(label, ok, true);
}

const root = mount(createBox({ width: "300px", height: "200px" }));
const scroller = createBox({ width: "100px", height: "40px", overflow: "auto" });
const child = createBox({ width: "50px", height: "20px", flexShrink: 0 });
scroller.append(createBox({ height: "40px", flexShrink: 0 }), child);
const card = createBox({
  width: "24px", height: "12px", padding: "3px", border: "1px solid red",
  transform: "translateX(10px) scale(2)", transformOrigin: "0 0"
});
root.append(scroller, card);
check("layout width", card.offsetWidth, 32);
check("visual width", card.getBoundingClientRect().width, 64);
check("visual x", card.getBoundingClientRect().x, 10);

check("computed width", getComputedStyle(card).width, "24px");
const sheet = new CSSStyleSheet();
sheet.insertRule(".move { transform: translateX(7px) }");
root.classList.add("move");
root.adoptedStyleSheets = [sheet];
check("nested visual transform", card.getBoundingClientRect().x, 17);

const seen = [], sizes = [];
const wrapper = {node: card};
const io = new IntersectionObserver((entries, owner) => {
  check("intersection owner", owner, io);
  for (const e of entries) seen.push(e);
}, { root, rootMargin: "10% 5px", scrollMargin: "0 0 25%", threshold: [0.5, 1, 0] });
const ro = new ResizeObserver((entries, owner) => {
  check("resize owner", owner, ro);
  for (const e of entries) sizes.push(e);
});
fails("bad unit", () => new IntersectionObserver(() => {}, { rootMargin: "1em" }), SyntaxError);
fails("bad threshold", () => new IntersectionObserver(() => {}, { threshold: -1 }), RangeError);
fails("bad box", () => ro.observe(card, { box: "padding" }), TypeError);
check("root margins", io.rootMargin, "10% 5px 10% 5px");
check("nested scroll margins", io.scrollMargin, "0px 0px 25% 0px");
check("thresholds", io.thresholds.join(), "0,0.5,1");
io.observe(child);
io.observe(child);
io.observe(card);
ro.observe(card, { box: "border-box" });
check("no synchronous records", io.takeRecords().length, 0);

globalThis.observerStep = step => {
  if (!step) {
    check("intersection count", seen.length, 2);
    check("intersection entry", seen[0] instanceof IntersectionObserverEntry, true);
    check("root x", seen[0].rootBounds.x, 2);
    check("root height", seen[0].rootBounds.height, 240);
    check("clip margin", seen[0].intersectionRatio, 0.5);
    check("visual bounds", seen[1].boundingClientRect.width, 64);
    check("resize count", sizes.length, 1);
    check("resize entry", sizes[0] instanceof ResizeObserverEntry, true);
    check("content start", sizes[0].contentRect.x, 3);
    check("layout border size", sizes[0].borderBoxSize[0].inlineSize, 32);
    check("layout content size", sizes[0].devicePixelContentBoxSize[0].blockSize, 12);
    ro.observe(wrapper, { box: "device-pixel-content-box" });
    io.unobserve(child);
    scroller.scrollTop = 20;
  } else {
    check("unobserved", seen.length, 2);
    check("box change reported once", sizes.length, 2);
    check("wrapper", sizes[1].target, wrapper);
    check("drained", io.takeRecords().length, 0);
    if (step === 2) {
      io.disconnect();
      ro.disconnect();
      globalThis.observerOptionsChecked = true;
    }
  }
};
