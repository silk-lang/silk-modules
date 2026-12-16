import { createBox, createCanvas, mount } from "@silkui/core";

const canvas = createCanvas(200, 100);
mount(createBox({ display: "block", width: 400, height: 300, backgroundColor: "white" }, canvas));
const ctx = canvas.getContext("2d");
ctx.fillStyle = "blue";
ctx.fillRect(0, 0, 200, 100);
ctx.getImageData(0, 0, 1, 1);

globalThis.label = () => {
  ctx.font = "20px sans-serif";
  ctx.fillStyle = "white";
  ctx.fillText("Hello", 10, 40);
  const m = ctx.measureText("Hello");
  if (!(m.width > 20 && m.width < 80 && m.actualBoundingBoxAscent > 8 &&
        m.fontBoundingBoxAscent >= m.actualBoundingBoxAscent)) throw new Error("text metrics changed");
  ctx.getImageData(0, 0, 1, 1);
};
globalThis.clippedPath = () => {
  ctx.clearRect(150, 0, 50, 100);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 60, 200, 40);
  ctx.clip();
  ctx.fillStyle = "red";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(100, 0);
  ctx.lineTo(100, 100);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.getImageData(0, 0, 1, 1);
};
globalThis.gradient = () => {
  const gradient = ctx.createLinearGradient(0, 0, 200, 0);
  gradient.addColorStop(0, "red");
  gradient.addColorStop(1, "blue");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 200, 100);
  ctx.getImageData(0, 0, 1, 1);
};
globalThis.triangle = () => {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(100, 0);
  ctx.lineTo(0, 100);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 200, 100);
  ctx.restore();
  ctx.getImageData(0, 0, 1, 1);
};
globalThis.effects = () => {
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "black";
  ctx.fillRect(150, 0, 50, 100);
  ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "red";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 20;
  ctx.fillRect(110, 40, 20, 20);
  ctx.restore();
  ctx.setTransform(0, 1, -1, 0, 70, 50);
  ctx.fillStyle = "white";
  ctx.fillText("Hello", 0, 0);
  ctx.getImageData(0, 0, 1, 1);
};
