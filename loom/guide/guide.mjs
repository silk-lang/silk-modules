// The standalone page for one guide example. See host.mjs.
import { mount } from "./host.mjs";
const live = location.pathname.includes("/live/");
const requested = new URL(location.href).searchParams.get("app") || (live ? "hello" : "album");
function tell(silkLive, detail) {
  if (parent !== window) parent.postMessage({ silkLive, app: requested, detail }, location.origin);
}
addEventListener("unhandledrejection", e => tell("failed", String(e.reason)));
await mount({ shell: document.body, requested, base: new URL("./", import.meta.url), live, page: true, tell });
