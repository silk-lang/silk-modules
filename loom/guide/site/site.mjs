const article = document.querySelector("article");
const aside = document.querySelector("aside");
const headings = article.querySelectorAll("h2[id]");
if (headings.length) {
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
for (const pre of article.querySelectorAll("pre")) {
  const copy = document.createElement("button");
  copy.textContent = "Copy";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      copy.textContent = "Copied";
    } catch {
      const selection = getSelection();
      selection.selectAllChildren(pre);
      copy.textContent = "Selected";
    }
    setTimeout(() => copy.textContent = "Copy",1400);
  });
  const box = document.createElement("div");
  box.className = "code";
  pre.replaceWith(box);
  box.append(pre,copy);
}
const tables = article.querySelectorAll("table.support");
if (tables.length) {
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Filter features or notes";
  search.setAttribute("aria-label",search.placeholder);
  const rows = [...article.querySelectorAll("table.support tbody tr")].map(row => [row,row.textContent.toLowerCase()]);
  const count = document.createElement("output");
  const bar = document.createElement("div");
  bar.className = "filter";
  bar.append(search,count);
  tables[0].previousElementSibling.before(bar);
  const filter = () => {
    const query = search.value.toLowerCase().trim();
    let matches = 0;
    for (const [row,label] of rows) {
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
const frames = new Map();
const observer = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    const app = target.dataset.demo || apps[target.dataset.shot];
    if (!app) continue;
    const frame = document.createElement("iframe");
    frame.title = "Interactive example · " + app;
    frame.src = "/live/?app=" + app;
    frame.hidden = true;
    const image = target.querySelector("img");
    const fallback = image || target.querySelector("a");
    const height = image ? Number(image.height) : 180;
    frame.height = String(height || 180);
    target.insertBefore(frame,fallback);
    frames.set(frame.contentWindow,{frame,app,fallback,image,height});
  }
},{rootMargin:"160px"});
addEventListener("message", event => {
  if (event.origin !== location.origin) return;
  const entry = frames.get(event.source);
  if (!entry || entry.app !== event.data?.app) return;
  const {frame,image,fallback,height,app} = entry;
  const spare = app === "swatches" && article.querySelector('[data-shot="native-swatches-preview"]');
  switch (event.data.silkLive) {
    case "ready": {
      frame.hidden = false;
      fallback.hidden = true;
      if (spare) spare.hidden = true;
      const main = frame.contentDocument.querySelector("main");
      const size = () => {
        frame.height = String(Math.max(image ? image.naturalHeight/2 : 72,main.scrollHeight + 4));
      };
      if (!image) {
        entry.resize = new ResizeObserver(size);
        entry.resize.observe(main);
      }
      size();
      break;
    }
    case "extra":
      frame.height = String(Math.max(height,180) + event.data.detail);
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
for (const box of article.querySelectorAll("[data-demo],[data-shot]")) observer.observe(box);
