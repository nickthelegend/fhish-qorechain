import { InputReceipts, SecurityNotice } from "../InputReceipts.jsx";
import { useEffect, useRef, useState } from "react";
import { articleHref, docUrl } from "./urls.js";
import { pages, slug } from "./guide.js";
import Brand from "../presentation/Brand.jsx";
import { Code, InstallTabs } from "../presentation/Code.jsx";
import { Files } from "./sources.jsx";
import "../styles.css";
import "../presentation/site.css";
import "./reader.css";

const groups = [...new Set(pages.map(p=>p.group))];
const components = {
  Code, InstallTabs, Files,
  a:({href, ...props}) => <a href={articleHref(href)} {...props}/>,
  h2:({children})=><h2 id={slug(String(children))} tabIndex="-1">{children}</h2>,
  pre:({children})=><Code label={children.props.className?.replace("language-","") || "Code"}>{String(children.props.children).trimEnd()}</Code>,
};

function DocNav({active,onSelect}) {
  const [query,setQuery] = useState("");
  const term = query.toLowerCase().trim();
  const hits = term && pages.flatMap(p=>{
    const sections = p.sections.filter(s=>s.text.includes(term));
    return sections.length || (p.title+" "+p.intro).toLowerCase().includes(term) ? [{p,sections}] : [];
  });
  const select = () => {setQuery("");onSelect()};
  return <nav className="topics" aria-label="Documentation topics"><label>Search documentation<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search pages and APIs…"/></label>
    {term ? <div>{!hits.length && <p role="status">No matches for “{query}”.</p>}{hits.map(({p,sections})=><div key={p.id}><a href={docUrl(p.id)} className="result-title" onClick={select}>{p.title}</a>{sections.map(s=><a key={s.id} href={docUrl(p.id, s.id)} onClick={select}>{s.label}</a>)}</div>)}</div> :
      groups.map(g=><div key={g}><h2>{g}</h2>{pages.filter(p=>p.group===g).map(p=><a key={p.id} href={docUrl(p.id)} aria-current={active===p.id ? "page":undefined} onClick={select}>{p.title}</a>)}</div>)}
  </nav>;
}

export default function Reader({ id }) {
  const [anchor,setAnchor] = useState("");
  const [open,setOpen] = useState(false);
  const heading = useRef(null);
  const page = pages.find(p=>p.id === id);
  useEffect(()=>{
    const change = ()=>{setAnchor(location.hash.slice(1));setOpen(false)};
    change();
    addEventListener("hashchange",change);
    return ()=>removeEventListener("hashchange",change);
  },[]);
  useEffect(()=>{
    document.title = (page?.title ?? "Page not found")+" · Fhish docs";
    const legacy = /^\d+$/.test(anchor) ? page?.sections[Number(anchor)-1]?.id : anchor;
    const target = legacy && document.getElementById(legacy);
    if (target) {target.focus({preventScroll:true});target.scrollIntoView();}
    else {window.scrollTo(0,0);heading.current?.focus({preventScroll:true});}
  },[page,anchor]);
  const next = pages[pages.indexOf(page)+1];
  return <div className="docs"><header className="doc-mast"><div className="wrap mast"><Brand context="Developer docs"/><a className="v-open" href="/#/overview">Open console ↗</a></div></header><div className="wrap doc-layout">
    <button className="topic-toggle" aria-expanded={open} aria-controls="topic-panel" onClick={()=>setOpen(!open)}>{open ? "Close topics":"Browse & search docs"} <span>{open ? "−":"+"}</span></button>
    <aside id="topic-panel" className={"topic-panel "+(open?"open":"")}><DocNav active={page?.id} onSelect={()=>setOpen(false)}/></aside>
    {page ? <main className="doc-main" key={page.id}><header className="doc-hero"><div><div className="doc-group">{page.group}</div><h1 ref={heading} tabIndex="-1">{page.title}</h1><p>{page.intro}</p></div><img src={"/art/"+page.art+".webp"} alt=""/></header><article className="doc-body">{page.id === "overview" && <SecurityNotice/>}<page.Body anchor={anchor} key={anchor} components={components}/><InputReceipts/>{next && <footer><a className="doc-next" href={docUrl(next.id)}>Next <strong>{next.title} →</strong></a></footer>}</article></main>
    : <main className="doc-main"><h1>Page not found</h1><a href={docUrl()}>Return to Introduction →</a></main>}</div></div>;
}
