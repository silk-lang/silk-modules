// Exercise a surface, an image decoded from its PNG and a second canvas
// drawing from that image. No external files or server are needed.
import { createBox, createCanvas, createImage, mount } from '@silkui/core';
const tile = createCanvas(48,48);
const ctx = tile.getContext('2d');
ctx.fillStyle = '#2468ce';
ctx.fillRect(0,0,48,48);
const image = createImage(tile.toDataURL(), {width:48,height:48});
await image.decode();
const copy = createCanvas(48,48);
copy.getContext('2d').drawImage(image,0,0);
mount(createBox({display:'flex',flexDirection:'row',width:144,height:48},tile,image,copy));
