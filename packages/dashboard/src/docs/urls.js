const aliases = { "secret-tally": "voting", introduction: "overview", proof: "qorechain" };

export function docUrl(id = "overview", section = "") {
  const page = aliases[id] ?? id;
  const path = page === "overview" ? "/docs/" : "/docs/" + page + "/";
  return section ? path + "#" + section : path;
}

// MDX sources also serve the legacy reader. Publish their topic/section references as real URLs.
export function articleHref(href) {
  return href?.startsWith("#") ? docUrl(...href.slice(1).split("/")) : href;
}
