import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { pages } from "./guide.js";
import "../styles.css";
import "./reader.css";

const groups = [...new Set(pages.map(p => p.group))];
const route = () => location.hash.slice(1).split("/");
const sectionHref = (page, index) => "#" + page.id + "/" + (index + 1);

function CodeBlock({ lang, code }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(code); setMessage("Copied"); }
    catch { setMessage("Select the code to copy"); }
  }
  return <div className="code-block"><div><span>{lang}</span><button onClick={copy} aria-label={`Copy ${lang} code`}>Copy</button><span role="status">{message}</span></div><pre tabIndex="0"><code>{code}</code></pre></div>;
}

function DocNav({ active, onSelect }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const results = term ? pages.flatMap(page => {
    const hits = page.sections.flatMap((section, index) => {
      const text = [section.heading, ...section.blocks.map(b => typeof b === "string" ? b : b.code ?? b.label)].join(" ").toLowerCase();
      return text.includes(term) ? [{ title: section.heading, href: sectionHref(page, index) }] : [];
    });
    return hits.length || page.title.toLowerCase().includes(term) ? [{ page, hits }] : [];
  }) : [];
  function select() { setQuery(""); onSelect(); }
  return <nav aria-label="Documentation topics" className="topics">
    <label>Search documentation<input type="search" placeholder="Search the docs…" value={query} onChange={e => setQuery(e.target.value)}/></label>
    {term ? <div aria-label="Search results">{results.length === 0 && <p role="status">No matches for “{query}”.</p>}
      {results.map(({ page, hits }) => <div key={page.id}><a className="result-title" onClick={select} href={"#" + page.id}>{page.title}</a>{hits.map(hit => <a onClick={select} href={hit.href} key={hit.href}>{hit.title}</a>)}</div>)}</div>
    : groups.map(group => <div key={group}><h2>{group}</h2>{pages.filter(p => p.group === group).map(p => <a key={p.id} href={"#" + p.id} aria-current={active === p.id ? "page" : undefined} onClick={select}>{p.title}</a>)}</div>)}
  </nav>;
}

function Reader() {
  const [[id, anchor], setRoute] = useState(route);
  const [open, setOpen] = useState(false);
  const heading = useRef(null);
  const article = pages.find(p => p.id === (id || "overview"));
  useEffect(() => {
    const change = () => { setRoute(route()); setOpen(false); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.title = (article?.title ?? "Page not found") + " · Fhish docs";
    const target = document.getElementById("section-" + anchor);
    if (target) { target.focus({ preventScroll:true }); target.scrollIntoView(); }
    else { window.scrollTo(0, 0); heading.current?.focus({ preventScroll:true }); }
  }, [article, anchor]);
  const words = article?.title.split(" ") ?? [];
  const accent = words.pop();
  const next = pages[pages.indexOf(article) + 1];
  return <div className="docs">
    <header className="doc-mast"><div className="wrap mast"><a className="brand" href="/"><img src="/art/mark.webp" alt=""/><b>Fhish</b><span>Developer docs</span></a><a className="btn" href="/#/overview">Open app ↗</a></div></header>
    <div className="doc-layout wrap">
      <button className="topic-toggle" aria-expanded={open} aria-controls="topic-panel" onClick={() => setOpen(!open)}>{open ? "Close topics" : "Browse & search docs"} <span aria-hidden="true">{open ? "−" : "+"}</span></button>
      <aside id="topic-panel" className={open ? "topic-panel open" : "topic-panel"}><DocNav active={article?.id} onSelect={() => setOpen(false)}/></aside>
      {article ? <main className="doc-main" key={article.id}>
        <header className="doc-hero"><div><div className="doc-group">{article.group}</div><h1 ref={heading} tabIndex="-1">{words.join(" ")} <em>{accent}</em></h1><p>{article.intro}</p></div><img src={"/art/" + article.art + ".webp"} alt=""/></header>
        <div className="doc-body">{article.sections.map(({heading, blocks}, i) => <section key={heading} id={"section-" + (i + 1)} tabIndex="-1"><h2>{heading}</h2>
          {blocks.map((b, j) => typeof b === "string" ? <p key={j}>{b}</p> : b.code ? <CodeBlock key={j} {...b}/> : <a className="doc-link" key={j} href={b.href}>{b.label} ↗</a>)}
        </section>)}
        {next && <footer><a className="doc-next" href={"#" + next.id}>Next <b>{next.title} →</b></a></footer>}</div>
      </main> : <main className="doc-main"><h1>Page not found</h1><a className="doc-link" href="#overview">Open developer overview →</a></main>}
    </div>
  </div>;
}
createRoot(document.getElementById("root")).render(<Reader/>);
