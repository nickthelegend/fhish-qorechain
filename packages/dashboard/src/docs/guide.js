import { useCasePages } from "./use-case-guides.jsx";
import { contracts } from "./Deployments.jsx";
import { interfaces, methodAnchor, methodLabel, signature } from "./contract-api.js";
import { libraryMethods } from "./library-methods.js";
import { cases } from "../presentation/cases.js";
const content = import.meta.glob("./pages/*.mdx", { eager:true, import:"default" });
const sources = import.meta.glob("./pages/*.mdx", { eager:true, query:"?raw", import:"default" });

const catalog = [
  ["overview","Start here","Introduction","Let a contract calculate with private data and reveal only the result its users need.","vault"],
  ["quickstart","Start here","Quickstart","Deploy a Solidity contract on Diana, double an encrypted integer and open the result in the sender’s browser.","processor"],
  ["concepts","Protocol","Core concepts","Follow a handle from the browser through computation, settlement and authorized disclosure.","crystal"],
  ["input-proofs","Protocol","ZK input proofs","Verify a browser-encrypted input and trace the attestation accepted by Diana.","stamp"],
  ["settlement","Protocol","Batches and settlement","Check the commitment that ties an encrypted computation to its result.","wafers"],
  ["watchtower","Protocol","The watchtower","Replay operations before the challenge window closes.","tower"],
  ["decryption","Protocol","Threshold decryption","Recover an authorized private result through QoreSeal, or publish a decision through the oracle.","split-key"],
  ["fhe","Reference","Solidity API","Signatures and call-site examples for the FHE library and network configuration.","key"],
  ["interfaces","Reference","Contract interfaces","Look up every callable method on the deployed contracts, including their examples and token interfaces.","permits"],
  ["sdk","Reference","SDK reference","Encrypt, attest, submit and open a result with the browser or Node client.","envelope"],
  ["token-standard","Reference","Confidential token standard","Choose a transfer overload, an operator or a converter for an encrypted asset.","tokens"],
  ["deployments","Reference","Diana deployments","Find contract addresses and their verified explorer receipts on chain 9800.","stamp"],
  ["relayer","Integration","Self-host the relayer","Start the local Docker stack and check the coprocessor and its three decryption nodes.","nodes"],
  ["qorechain","Integration","QoreChain integration","Authorize an EVM sender and verify post-quantum signatures on Diana.","stamp"],
  ["cosmos","Integration","Fhish Native and CosmWasm","Follow the two-VM payment and the governance path to a public native deployment.","rings"],
  ["compatibility","Integration","Zama, Fhenix and OpenZeppelin","Compile unchanged upstream contracts and check which operations are supported.","crystal"],
  ...cases.map(([id,title,description,art])=>[id,"Applications",title,
    id === "token" ? "Transfer encrypted units and grant a holder, operator or auditor the permissions they need." : description,art]),
  ["salary-band","Applications","Salary band","Check a private salary against an inclusive public range.","scale"],
  ["bridge","Applications","Two-chain bridge","Lock a public asset, relay its receipt and unwrap on the return journey.","rings"],
  ["threat-model","Trust","Security and threat model","Understand who can open a value, who can halt execution and what a receipt proves.","keyhole"],
  ["performance","Trust","Performance","Compare measured TFHE latency, serialized sizes and Diana settlement gas.","scale"],
  ["whitepaper","Trust","Whitepaper","Read the protocol, threshold construction and measured results in PDF or Markdown.","envelope"],
  ["changelog","Trust","Changelog","Trace the changes to the deployed protocol and the evidence for each release.","wafers"],
  ["faq","Trust","Frequently asked questions","Diagnose input attestations, pending results and connection problems.","lens"],
];

export const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
export const pages = catalog.map(([id,group,title,intro,art]) => {
  const path = "./pages/"+id+".mdx";
  const raw = sources[path];
  if (!raw || !content[path]) throw Error("Missing MDX page: "+id);
  const headings = [...raw.matchAll(/^## (.+)$/gm)].map(m => ({label:m[1],id:slug(m[1]),index:m.index}));
  const sections = headings.map((h,i)=>({...h,text:raw.slice(h.index,headings[i+1]?.index).toLowerCase()}));
  for (const section of sections) {
    const methods = section.id === "compatibility-facade" ? libraryMethods.compatibility
      : section.id === "pqc-library" ? libraryMethods.pqc : [];
    section.text += " " + methods.map(method => method.signature).join(" ").toLowerCase();
  }
  if (id === "deployments") {
    sections[0].text += " " + contracts.map(([name, record]) => name + " " + record.address).join(" ").toLowerCase();
  }
  if (id === "interfaces") {
    for (const [name,abi] of Object.entries(interfaces)) {
      sections.push({label:name,id:name.toLowerCase(),text:name.toLowerCase()});
      for (const item of abi) {
        const label = methodLabel(name, item);
        sections.push({label, id:methodAnchor(name, item), text:(label+" "+signature(item)).toLowerCase()});
      }
    }
  }
  return {id,group,title,intro,art,Body:content[path],sections};
}).concat(useCasePages(slug));
