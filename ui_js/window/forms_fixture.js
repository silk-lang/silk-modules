import { createElement, mount } from "@silkui/core";
const root = createElement("div");
const form = createElement("form");
const email = createElement("input", { type: "email" });
email.id = "em";
email.setAttribute("name", "email");
email.required = true;
const pass = createElement("input", { type: "password" });
pass.id = "pw";
pass.setAttribute("name", "pw");
pass.value = "secret";

const fs = createElement("fieldset");
fs.disabled = true;
const lg = createElement("legend");
const inLg = createElement("input", { type: "text" });
inLg.id = "inlg";
lg.appendChild(inLg);
const inFs = createElement("input", { type: "text" });
inFs.id = "infs";
inFs.setAttribute("name", "infs");
fs.append(lg, inFs);

const sel = createElement("select");
sel.id = "sel";
sel.setAttribute("name", "role");
const o1 = createElement("option");
o1.value = "dev";
o1.text = "Developer";
const o2 = createElement("option");
o2.value = "ops";
o2.text = "Ops";
sel.append(o1, o2);
const btn = createElement("button");
btn.id = "go";
const prog = createElement("progress");
prog.max = 10;
prog.value = 4;
const meter = createElement("meter");
meter.min = 0;
meter.max = 100;
meter.low = 30;
meter.high = 70;
meter.optimum = 80;
meter.value = 20;
const color = createElement("input", { type: "color" });
color.value = "#336699";
const cb = createElement("input", { type: "checkbox" });
cb.checked = true;
form.append(email, pass, fs, sel, prog, meter, color, cb, btn);
root.appendChild(form);
const cards = [];
for (let i = 0; i < 40; i++) {
  const c = createElement("article");
  c.className = "card";
  for (let j = 0; j < 15; j++) {
    const s = createElement("span");
    s.textContent = "x";
    c.appendChild(s);
  }
  cards.push(c);
  root.appendChild(c);
}
mount(root);

globalThis.report = () => {
  if (!email.matches("input:invalid") || form.reportValidity()) throw new Error("expected invalid controls");
};
globalThis.makeValid = () => {
  email.value = "ada@example.com";
  sel.value = "ops";
  const fd = new FormData(form);
  if (fd.get("email") !== "ada@example.com" || fd.get("pw") !== "secret" || fd.get("role") !== "ops") {
    throw new Error("FormData values changed");
  }
  if (fd.has("infs")) throw new Error("disabled fieldset leaked");
};
globalThis.hide = () => {
  for (let i = 0; i < 35; i++) cards[i].setAttribute("hidden", "");
};
