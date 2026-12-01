import React from "react";
import { articleHref } from "./urls.js";

// These guides share a source with the repository docs. Render their headings, examples and links
// with the same searchable, keyboard-accessible blocks as the other developer guides.
const files = import.meta.glob("../../../../docs/use-cases/*.md", { eager: true, query: "?raw", import: "default" });
const sources = import.meta.glob([
  "../../../contracts/src/usecases/*.sol", "../../../contracts/src/examples/*.sol",
  "../../../node/src/usecases/scenarios.mjs", "../../../../docs/proof/use-cases-*.json", "../../../../docs/proof/diana-e2e.json", "../../../../TESTING.md", "../../../../deployments/diana.json",
], { eager: true, query: "?url&no-inline", import: "default" });

const art = {
  README: "crystal", token: "tokens", auction: "gavel", payroll: "payroll", swap: "swap", lending: "scale",
  voting: "vote", score: "score", airdrop: "airdrop", mandate: "mandate", bridge: "bridge",
};
const route = name => name === "README" ? "use-cases" : "use-case-" + name;
const fileName = path => path.split("/").pop();
const sourceUrls = Object.fromEntries(Object.entries(sources).map(([path, href]) => [fileName(path), href]));

function resolveLink(href) {
  if (href.startsWith("https://")) return href;
  if (href.endsWith("dashboard/src/docs/guide.js")) return "#secret-tally";
  if (!href.includes("/") && href.endsWith(".md")) return "#" + route(href.slice(0, -3));
  const source = sourceUrls[fileName(href)];
  if (!source) throw new Error("Unresolved use case guide link " + href);
  return source;
}

function readPage(name, source, slug) {
  let section;
  let example;
  let paragraph = [];
  const sections = [];
  const lines = source.trim().split("\n");
  const title = lines.shift().replace(/^# /, "");
  const intro = lines.splice(0, lines.findIndex(line => line.startsWith("## "))).join(" ").trim();
  function flush() {
    if (paragraph.length) section.blocks.push(paragraph.join(" "));
    paragraph = [];
  }
  for (const line of lines) {
    if (example) {
      if (line.startsWith("```")) {
        section.blocks.push({ lang: example.lang, code: example.lines.join("\n") });
        example = undefined;
      } else example.lines.push(line);
    } else if (line.startsWith("## ")) {
      flush();
      section = { heading: line.slice(3), blocks: [] };
      sections.push(section);
    } else if (line.startsWith("```")) {
      flush();
      example = { lang: line.slice(3) === "sh" ? "Shell" : "JavaScript", lines: [] };
    } else if (line.startsWith("|") || line.startsWith("[")) {
      flush();
      const links = [...line.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)];
      for (const [, label, href] of links) {
        const detail = line.startsWith("|") ? line.split("|")[2].trim() : "";
        section.blocks.push({ label: detail ? label + " · " + detail : label, href: resolveLink(href) });
      }
    } else if (line.trim()) paragraph.push(line.trim());
    else flush();
  }
  flush();
  if (name !== "README") {
    const section = name === "bridge" ? "diana-deployments" : "diana-result";
    const blocks = [{label: "Application and Diana transaction", href: "#" + name + "/" + section}];
    if (name === "score") blocks.push({label: "Salary band transaction", href: "#salary-band/diana-result"});
    sections.push({heading: "Diana evidence", blocks});
  }
  const searchSections = sections.map(({heading, blocks}) => ({
    id: slug(heading), label: heading,
    text: [heading, ...blocks.map(block => typeof block === "string" ? block : block.code ?? block.label)].join(" ").toLowerCase(),
  }));
  function Body({components: {h2: Heading, Code}}) {
    return sections.map(({heading, blocks}) => <section key={heading}>
      <Heading>{heading}</Heading>
      {blocks.map((block, index) => {
        if (typeof block === "string") return <p key={index}>{block}</p>;
        if (block.code) return <Code key={index} label={block.lang}>{block.code}</Code>;
        return <p key={index}><a href={articleHref(block.href)}>{block.label}</a></p>;
      })}
    </section>);
  }
  return { id: route(name), group: "Node SDK guides", title, intro, art: art[name], sections: searchSections, Body };
}
export const useCasePages = slug => Object.keys(art).map(name =>
  readPage(name, files["../../../../docs/use-cases/" + name + ".md"], slug));
