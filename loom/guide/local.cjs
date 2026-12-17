const path = require("node:path");
const types = { ".wasm": "application/wasm", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".ttf": "font/ttf", ".woff2": "font/woff2", ".html": "text/html" };

exports.mount = async function mount(context, dir) {
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    const file = url.pathname.substring(1).replace(/(^|\/)$/, "$1index.html");
    if (url.host !== "guide.test" || !/^[a-zA-Z0-9./-]+$/.test(file) || !types[path.extname(file)]) return route.abort();
    return route.fulfill({ path: path.join(dir, file), contentType: types[path.extname(file)] });
  });
};
