import { createBox, createElement, createText, mount } from '@silkui/core';
const root = createBox({ display: 'flex', flexDirection: 'column', width: 300, height: 200 });
const lbl1 = createElement('label');
lbl1.htmlFor = 'cb1';
lbl1.style.set({ width: 200, height: 30 });
lbl1.appendChild(createText('Agree'));
const cb1 = createElement('input', { type: 'checkbox' });
cb1.id = 'cb1';
cb1.style.set({ width: 20, height: 20 });
globalThis.cb1 = cb1;
globalThis.cb1Events = [];
for (const name of ['click', 'input', 'change']) cb1.addEventListener(name, () => cb1Events.push(name));

const lbl2 = createElement('label');
lbl2.style.set({ display: 'flex', flexDirection: 'row', width: 200, height: 30 });
const btn = createElement('button');
btn.type = 'button';
btn.setAttribute('role', 'checkbox');
btn.style.set({ width: 20, height: 30 });
globalThis.btnClicks = 0;
btn.addEventListener('click', () => { globalThis.btnClicks++; });
const cap2 = createElement('span');
cap2.style.set({ width: 100, height: 30 });
cap2.appendChild(createText('Save'));
lbl2.append(btn, cap2);

const lbl3 = createElement('label');
lbl3.style.set({ display: 'flex', flexDirection: 'row', width: 200, height: 30 });
const dyn = createElement('input');
dyn.type = 'checkbox';
dyn.style.set({ width: 20, height: 30 });
globalThis.dyn = dyn;
const cap3 = createElement('span');
cap3.style.set({ width: 100, height: 30 });
cap3.appendChild(createText('Dyn'));
lbl3.append(dyn, cap3);

root.append(lbl1, cb1, lbl2, lbl3);
mount(root);
