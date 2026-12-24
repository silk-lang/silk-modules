import { createBox, createText, mount } from "@silkui/core";
import { desktop } from "@silkui/window";

const root = mount(createBox({ width: 480, height: 320, backgroundColor: "#e5ecff" }));
const title = createText("Silk and Silk UI");
title.style.set({ fontSize: 24, color: "#243657" });
root.append(title);
requestAnimationFrame(ms => {
  print("Presented on the next frame");
  requestAnimationFrame(() => desktop.quit(0));
});
