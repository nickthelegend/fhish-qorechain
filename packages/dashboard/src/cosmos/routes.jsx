import { lazy, Suspense } from "react";

export const tabs = ["Overview", "Pay", "Mandate", "Score", "Verify", "Cosmos"];
const Cosmos = lazy(() => import("./Cosmos.jsx"));

export function CosmosRoute() {
  return <Suspense fallback={<main className="wrap" role="status">Opening the Cosmos ledger…</main>}><Cosmos/></Suspense>;
}
