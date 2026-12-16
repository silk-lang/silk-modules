// Port of the image/range fixture in tree's JS window host tests.
import { createElement, mount, RangeInput, Canvas } from "@silkui/core";

const wrap = createElement("div");
const slider = createElement("input", { type: "range" });
slider.min = "1";
slider.max = "4";
slider.step = "0.5";
slider.value = "1.5";
slider.style.cssText = "width:200px;height:24px;accent-color:rgb(200,100,50);";
const events = [];
slider.addEventListener("input", () => events.push("i:" + slider.value));
slider.addEventListener("change", () => events.push("c:" + slider.value));
wrap.appendChild(slider);

const img = createElement("img");
img.src = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="120" height="80">' +
  '<rect width="120" height="80" fill="#e05a2b"/></svg>');
wrap.appendChild(img);
const canvas = new Canvas();
canvas.width = 16;
canvas.height = 16;
wrap.appendChild(canvas);
mount(wrap);

globalThis.focusRange = () => {
  if (!(slider instanceof RangeInput) || slider.value !== "1.5" || slider.valueAsNumber !== 1.5) {
    throw new Error("range input initialization failed");
  }
  slider.focus();
};
globalThis.drawRange = () => {
  if (slider.value !== "2" || events.join(",") !== "i:2,c:2") throw new Error("range step or events failed");
  if (!img.complete || img.naturalWidth !== 120 || img.naturalHeight !== 80) throw new Error("image decode failed");
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, 16, 16);
  const px = ctx.getImageData(8, 8, 1, 1).data;
  if (px[0] < 180 || px[3] < 200) throw new Error("wrong pixel");
  canvas.toBlob(blob => {
    if (blob && blob.type === "image/png" && blob.size > 20) canvas.id = "all_ok";
  });
};
