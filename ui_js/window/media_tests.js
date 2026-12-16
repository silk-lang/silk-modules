import { createBox, createImage, createCanvas, mount } from "@silkui/core";
const img = createImage("asset:unknown");
img.addEventListener("load", e => print(e.type, img.naturalWidth, img.naturalHeight));
img.addEventListener("error", e => print("stale"));
img.src = "data:image/svg+xml,%3Csvg viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='red'/%3E%3C/svg%3E";
const photo = createImage("asset:photo-00.png");
photo.decode().then(() => print("decode", photo.naturalWidth, photo.naturalHeight));
const jpeg = createImage("asset:photo-01.jpg");
jpeg.onload = () => print("jpeg", jpeg.naturalWidth, jpeg.naturalHeight);
const bad = createImage("data:image/png;base64,-----");
bad.onerror = e => print(e.type);
mount(createBox({ width: 96, height: 64, alignItems: "flex-start" }, img));
const canvas = createCanvas(32,32);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "blue";
ctx.fillRect(0,0,32,32);
const data = ctx.getImageData(0,0,1,1);
print("canvas",data.data.join(","),data.data instanceof Uint8ClampedArray);
const grid = ctx.createImageData(2,2);
grid.data.set([1,1,1,255,2,2,2,255,3,3,3,255,4,4,4,255]);
function check(ok, label) { if (!ok) throw new Error(label); }
createImageBitmap(grid).then(copied => {
  check(copied instanceof ImageBitmap && copied._pixels.data[0] === 1, "snapshot");
  createImageBitmap(copied, { imageOrientation:"flipY" }).then(bitmap => {
    check(bitmap._pixels.data[0] === 3, "flip");
    bitmap.close();
    print("ok");
  });
  createImageBitmap(copied,{resizeWidth:1,resizeHeight:1,resizeQuality:"high"}).then(bitmap => {
    check(bitmap._pixels.data[0] === 3, "shrink");
    bitmap.close();
    print("ok");
  });
  createImageBitmap(copied,{resizeWidth:4,resizeQuality:"pixelated"}).then(bitmap => {
    check(bitmap.width===4 && bitmap.height===4 && bitmap._pixels.data[4]===1, "grow");
    bitmap.close();
    print("bitmap");
  });
  copied.close();
  createImageBitmap(copied).catch(e => print(e.name));
});
grid.data[0] = 9;
createImageBitmap(grid,1,-1,2,2).then(bitmap => {
  check(bitmap._pixels.data.join(",")==="0,0,0,0,0,0,0,0,2,2,2,255,0,0,0,0", "transparent crop");
  bitmap.close();
  print("crop");
});
ctx.drawImage(img, 0, 0);
check(ctx.getImageData(1,1,1,1).data[0]===255, "draw image");
const uri = canvas.toDataURL();
check(uri.startsWith("data:image/png;base64,"), "data url");
const roundTrip = createImage(uri);
roundTrip.onload = () => print("round trip",roundTrip.naturalWidth);
canvas.toBlob(blob => createImageBitmap(blob).then(bitmap => {
  check(bitmap._pixels.data[0]===255 && bitmap.width===32,"png blob");
  bitmap.close();
  print("blob");
}));
const blank = createCanvas(3,3);
check(blank.toDataURL().startsWith("data:image/png;base64,"),"empty bitmap");
const reset = blank.getContext("2d");
reset.fillStyle = "red";
reset.fillRect(0,0,3,3);
blank.width = 5;
check(reset.fillStyle==="#000000" && reset.getImageData(1,1,1,1).data[3]===0, "resize");
const logo = new Image(20,18);
logo.src = "asset:orbit.svg";
check(logo.width===20 && logo.naturalHeight===120, "intrinsic");
const blob = new Blob(["été"],{type:"text/plain"});
blob.text().then(text => print("blob text",blob.size,text));
requestAnimationFrame(() => { blank.width = 7; });
