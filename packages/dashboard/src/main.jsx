import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import Landing from "./Landing.jsx";
import { CosmosRoute, tabs } from "./cosmos/routes.jsx";
import "./styles.css";

const Proof = lazy(() => import("./Proof.jsx"));
const Console = lazy(() => import("./App.jsx"));

function Router() {
  const [hash, setHash] = useState(location.hash);
  const tab = tabs.find(name => hash === "#/" + name.toLowerCase());
  useEffect(() => {
    const route = () => setHash(location.hash);
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);
  useEffect(() => {
    document.title = (tab ?? "Compute on sealed data") + " · Fhish on QoreChain";
    const target = !tab && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash, tab]);
  if (tab === "Cosmos") return <CosmosRoute/>;
  return tab ? <Suspense fallback={<main className="wrap" role="status">Opening console…</main>}><Console tab={tab}/></Suspense> : <Landing/>;
}

const root = document.getElementById("root");
if (/^\/proof\/?$/.test(location.pathname)) createRoot(root).render(<Suspense><Proof/></Suspense>);
else if (root.hasChildNodes() && !location.hash.startsWith("#/")) hydrateRoot(root, <Router/>);
else createRoot(root).render(<Router/>);
