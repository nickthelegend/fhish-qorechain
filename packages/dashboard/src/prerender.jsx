// Used only by the static build. Live RPC reads run in browser effects.
import { renderToString } from "react-dom/server";
import Landing from "./Landing.jsx";
import Reader from "./docs/Reader.jsx";
import { pages } from "./docs/guide.js";
import { docUrl } from "./docs/urls.js";
import Proof, { proofDescription } from "./Proof.jsx";

export function* renderPages() {
  yield { url: "/", title: "Compute on sealed data · Fhish on QoreChain",
    description: "Compute on encrypted data on QoreChain. Verify ML-DSA-87 batch signatures and open recipient-bound results in your browser.",
    body: renderToString(<Landing/>) };
  for (const page of pages) {
    yield { url: docUrl(page.id), title: page.title + " · Fhish docs", description: page.intro,
      body: renderToString(<Reader id={page.id}/>) };
  }
  yield { url: "/proof", title: "Diana proof index · Fhish", description: proofDescription, body: renderToString(<Proof/>) };
}
