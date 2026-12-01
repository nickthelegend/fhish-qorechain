import { createRoot, hydrateRoot } from "react-dom/client";
import Reader from "./Reader.jsx";
import { pages } from "./guide.js";
import { docUrl } from "./urls.js";

const path = location.pathname.replace(/\/index\.html$/, "/");
const id = path.split("/")[2] || "overview";
function followLegacyBookmark() {
  if (id !== "overview" || !location.hash) return false;
  const [topic, section] = location.hash.slice(1).split("/");
  if (!["introduction", "secret-tally", "proof"].includes(topic) && !pages.some(p => p.id === topic)) return false;
  const target = new URL(docUrl(topic, section), location.origin);
  target.search = location.search;
  if (location.pathname === target.pathname) {
    history.replaceState(null, "", target.href);
    return false;
  }
  location.replace(target.href);
  return true;
}
if (!followLegacyBookmark()) {
  addEventListener("hashchange", followLegacyBookmark);
  const root = document.getElementById("root");
  const reader = <Reader id={id}/>;
  if (root.hasChildNodes()) hydrateRoot(root, reader);
  else createRoot(root).render(reader);
}
