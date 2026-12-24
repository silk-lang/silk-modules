// The site's behaviour, after the original Silk UI docs program
// (silk-ui/docs/src/site.silk): a theme switch that is remembered, a menu for
// narrow windows, copy buttons, the list of a page's sections, inline demos,
// window examples in frames and moves between pages without reloading.
const root = document.documentElement;
const languages = { silk:"Silk", vel:"Vel", sh:"Shell", toml:"TOML", js:"JavaScript", html:"HTML", yaml:"YAML", json:"JSON", css:"CSS" };

function theme() {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("silk-ui-theme", root.dataset.theme); } catch {}
}

function menu(open = document.querySelector("nav.menu").hidden) {
  const panel = document.querySelector("nav.menu");
  panel.hidden = !open;
  document.querySelector("button.menu").setAttribute("aria-expanded", String(open));
}

function copyButton(button, source) {
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(source.textContent);
      button.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(source);
      button.textContent = "Selected";
    }
    clearTimeout(timer);
    timer = setTimeout(() => button.textContent = "Copy", 1600);
  });
}

function sections(article, aside) {
  aside.replaceChildren();
  const headings = article.querySelectorAll("h2[id]");
  if (headings.length < 2) return;
  const title = document.createElement("strong");
  title.textContent = "On this page";
  aside.append(title);
  for (const heading of headings) {
    const link = document.createElement("a");
    link.href = "#" + heading.id;
    link.textContent = heading.textContent;
    aside.append(link);
  }
}

function listings(page) {
  for (const figure of page.querySelectorAll("figure.listing")) {
    copyButton(figure.querySelector("button"), figure.querySelector("pre"));
  }
  // A fenced block shows its language, or the title of its fence.
  for (const pre of page.querySelectorAll("pre")) {
    if (pre.closest(".listing,.code")) continue;
    const figure = pre.parentElement.tagName === "FIGURE" ? pre.parentElement : null;
    const caption = figure?.querySelector("figcaption");
    const language = (pre.querySelector("code")?.className.match(/language-(\S+)/) || [])[1] || "";
    const box = document.createElement("div");
    box.className = "code";
    const bar = document.createElement("div");
    bar.className = "listing-bar";
    const name = document.createElement("span");
    name.textContent = caption ? caption.textContent : languages[language] || "Output";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy";
    copy.setAttribute("aria-label", "Copy this code");
    bar.append(name, copy);
    (figure || pre).replaceWith(box);
    box.append(bar, pre);
    copyButton(copy, pre);
  }
}

function support(article) {
  const tables = article.querySelectorAll("table.support");
  if (!tables.length) return;
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Filter features or notes";
  search.setAttribute("aria-label", search.placeholder);
  const rows = [...article.querySelectorAll("table.support tbody tr")].map(row => [row, row.textContent.toLowerCase()]);
  const count = document.createElement("output");
  const bar = document.createElement("div");
  bar.className = "filter";
  bar.append(search, count);
  tables[0].previousElementSibling.before(bar);
  const filter = () => {
    const query = search.value.toLowerCase().trim();
    let matches = 0;
    for (const [row, label] of rows) {
      row.hidden = !label.includes(query);
      if (!row.hidden) matches++;
    }
    count.textContent = matches + " of " + rows.length;
  };
  search.oninput = filter;
  filter();
}

// Leave fallback images and links visible until a specific guest is ready.
const apps = {
  "native-hello":"hello", "native-pad":"pad", "native-pad-closing":"pad",
  "native-swatches":"swatches", "tree-window":"tree", "tree-card":"card",
  "tree-card-hover":"card", "tree-clicker":"clicker", "tree-field":"field",
  "tree-remote":"remote", "native-board":"board", "native-album":"album",
  "native-plans-sheet":"plans-sheet", "native-inbox-tailwind":"inbox-tailwind"
};
// Like the original, a demo runs inline in the page. Its own stylesheets
// stay in a shadow root, and its fallback link stays until it is ready.
const mounted = new Set();
let host;
async function inline(box) {
  const app = box.dataset.demo;
  const fallback = box.querySelector(":scope > a");
  const holder = document.createElement("div");
  holder.className = "demo-body";
  const shadow = holder.attachShadow({mode:"open"});
  const sheets = ["plans.css","guide.css"].map(name => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/live/" + name;
    return new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; shadow.append(link); });
  });
  const shell = document.createElement("div");
  shell.className = "guide-body";
  shell.append(document.createElement("main"));
  shadow.append(shell);
  holder.hidden = true;
  box.append(holder);
  let stop;
  try {
    await Promise.all(sheets);
    host ||= import("/live/host.mjs");
    const {mount} = await host;
    if (!holder.isConnected) return;
    stop = await mount({shell, requested:app, base:new URL("/live/", location.href), live:true, styles:shadow,
      tell: (status) => {
        if (status === "ready") { holder.hidden = false; fallback.hidden = true; }
      }});
    mounted.add(stop);
  } catch (error) {
    stop?.();
    holder.remove();
    fallback.hidden = false;
  }
}

const frames = new Map();
const observer = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    if (target.dataset.demo) {
      inline(target);
      continue;
    }
    const app = apps[target.dataset.shot];
    if (!app) continue;
    const frame = document.createElement("iframe");
    frame.title = "Interactive example · " + app;
    // The example on a WebGPU canvas, as the original draws it; a browser
    // without WebGPU or JSPI is sent on to the DOM guest at /live/?app=.
    frame.src = "/live/window.html?app=" + app;
    // Laid out but unseen until it is ready: a canvas takes its size from
    // the frame. It is as wide as the picture, as the original's frames are.
    frame.className = "starting";
    const image = target.querySelector("img");
    const fallback = image || target.querySelector(":scope > a");
    const height = image ? Number(image.height) : 180;
    frame.height = String(height || 180);
    if (image?.width) frame.style.width = image.width + "px";
    fallback.before(frame);
    frames.set(frame.contentWindow, {frame, app, fallback, image, height});
  }
}, {rootMargin:"160px"});
addEventListener("message", event => {
  if (event.origin !== location.origin) return;
  const entry = frames.get(event.source);
  if (!entry || entry.app !== event.data?.app) return;
  const {frame, image, fallback, height, app} = entry;
  const spare = app === "swatches" && document.querySelector('[data-shot="native-swatches-preview"]');
  switch (event.data.silkLive) {
    case "ready": {
      frame.className = "";
      fallback.hidden = true;
      if (spare) spare.hidden = true;
      // The DOM guest is as tall as its content; a canvas fills the frame,
      // which keeps the picture's height.
      const main = frame.contentDocument.querySelector("main");
      const size = () => {
        frame.height = String(Math.max(image ? image.naturalHeight/2 : 72, main ? main.scrollHeight + 4 : height));
      };
      if (!image && main) {
        entry.resize = new ResizeObserver(size);
        entry.resize.observe(main);
      }
      size();
      break;
    }
    case "extra":
      frame.height = String(Math.max(height, 180) + event.data.detail);
      break;
    case "closed":
    case "failed":
      entry.resize?.disconnect();
      frame.remove();
      frames.delete(event.source);
      fallback.hidden = false;
      if (spare) spare.hidden = false;
      break;
  }
});

function enhance() {
  const page = document.getElementById("page");
  const article = page.querySelector("article");
  const aside = page.querySelector("aside");
  if (article && aside) sections(article, aside);
  listings(page);
  if (article) support(article);
  for (const box of page.querySelectorAll("[data-demo],[data-shot]")) observer.observe(box);
}

// Moving to another page replaces the page below the top bar, as the original
// does, and keeps the browser's history. Anything that fails loads normally.
let shown = location.pathname;
async function show(url, push) {
  const target = new URL(url, location.href);
  try {
    const response = await fetch(target.pathname);
    if (!response.ok && response.status !== 404) throw new Error(response.statusText);
    const next = new DOMParser().parseFromString(await response.text(), "text/html");
    const page = next.getElementById("page");
    if (!page) throw new Error("not a guide page");
    for (const stop of mounted) stop();
    mounted.clear();
    for (const {resize} of frames.values()) resize?.disconnect();
    frames.clear();
    observer.disconnect();
    document.getElementById("page").replaceWith(document.adoptNode(page));
    document.querySelector(".tabs").replaceWith(document.adoptNode(next.querySelector(".tabs")));
    document.querySelector("nav.menu").replaceWith(document.adoptNode(next.querySelector("nav.menu")));
    document.title = next.title;
    if (push) history.pushState(null, "", target.href);
    shown = target.pathname;
    enhance();
    const anchor = target.hash && document.getElementById(decodeURIComponent(target.hash.slice(1)));
    if (anchor) anchor.scrollIntoView();
    else if (push) scrollTo(0, 0);
  } catch {
    location.assign(target.href);
  }
}

document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const button = event.target.closest("button");
  if (button?.classList.contains("theme")) return theme();
  if (button?.classList.contains("menu")) return menu();
  const link = event.target.closest("a[href]");
  if (!link || link.target || link.hasAttribute("download")) return;
  const target = new URL(link.href, location.href);
  if (target.origin !== location.origin || /^\/(live|shots|fonts)\//.test(target.pathname)) return;
  if (target.pathname === shown) return;
  event.preventDefault();
  show(target.href, true);
});
addEventListener("popstate", () => {
  if (location.pathname !== shown) show(location.href, false);
});
enhance();
