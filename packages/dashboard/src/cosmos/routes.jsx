import { lazy, Suspense } from "react";

export const tabs = ["Overview", "Pay", "Auction", "Trade", "Mandate", "Score", "Examples", "Verify", "Cosmos"];
const Cosmos = lazy(() => import("./Cosmos.jsx"));

export function CosmosRoute() {
  return <Suspense fallback={<main className="wrap" role="status">Opening the Cosmos ledger…</main>}><Cosmos/></Suspense>;
}
