#!/usr/bin/env bash
# Publish only compiled browser assets and the public deployment record to Vercel.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"
work=$(mktemp -d "${TMPDIR:-/tmp}/fhish-vercel.XXXXXX")
trap 'rm -rf "$work"' EXIT
src="$work/source"
site="$work/site"
mkdir -p "$src" "$site/.vercel/output/static"
# Build a reproducible snapshot even while local signers or other contributors are working.
revision=$(git rev-parse HEAD)
git fetch --no-tags origin refs/heads/main
if ! git merge-base --is-ancestor FETCH_HEAD "$revision"; then
  echo "Release stopped: origin/main contains commits outside this checkout" >&2
  exit 1
fi
inputs=(deploy/demo/proof/latency-diana.json deploy/web docs/shots/featured.jpg scripts/verify-ceremony.mjs scripts/challenge-watch.mjs docs/OPERATORS.md packages/dashboard packages/sdk/src packages/engine/build-input-cli.mjs packages/engine/input_proof.mjs packages/node/src/{lib,shared,proof-log}.mjs packages/contracts/src packages/solidity deployments/diana.json deployments/diana-original.json docs/use-cases TESTING.md packages/node/src/usecases/scenarios.mjs docs/DEPLOY.md docs/THREAT_MODEL.md docs/proof examples)
for optional in cross-vm docs/whitepaper; do
  if git cat-file -e "$revision:$optional" 2>/dev/null; then inputs+=("$optional"); fi
done
git archive "$revision" -- "${inputs[@]}" | tar -xf - -C "$src"
ln -s "$repo/node_modules" "$src/node_modules"
ln -s "$repo/packages/sdk/node_modules" "$src/packages/sdk/node_modules"
ln -s "$repo/packages/dashboard/node_modules" "$src/packages/dashboard/node_modules"
ln -s "$repo/packages/node/node_modules" "$src/packages/node/node_modules"
ln -s "$repo/packages/contracts/out" "$src/packages/contracts/out"
mkdir -p "$src/.data/diana/keys"
# The normal generator needs just these hashes, which are public constructor arguments.
node --input-type=module - "$src" <<'JS'
import fs from "node:fs";
import path from "node:path";
const root = process.argv[2];
const d = JSON.parse(fs.readFileSync(path.join(root, "deployments/diana.json")));
if (d.chainId !== 9800 || d.network !== "diana") throw Error("Expected the Diana manifest");
const [hashes, threshold] = d.txs.FhishCommittee.constructorArguments;
if (hashes.length !== 3 || Number(threshold) !== 2) throw Error("Unexpected committee");
const descriptor = { keySetId: d.keySetId, nodes: hashes.map((mldsaKeyHash, index) => ({index, mldsaKeyHash})),
  coprocessor: {mldsaKeyHash: d.coprocessorKeyHash} };
fs.writeFileSync(path.join(root, ".data/diana/keys/public.json"), JSON.stringify(descriptor));
JS
api=/api/fhish
(
  cd "$src/packages/dashboard"
  node scripts/gen.mjs
  env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" \
    VITE_FHISH_NETWORK=diana VITE_FHISH_RPC=https://evm-testnet.qore.host \
    VITE_FHISH_RELAYER="$api" VITE_FHISH_NODE0="$api/node0" VITE_FHISH_NODE1="$api/node1" VITE_FHISH_NODE2="$api/node2" \
    node scripts/build.mjs "$site/.vercel/output/static"
)
test -s "$site/.vercel/output/static/index.html"
test -s "$site/.vercel/output/static/docs/index.html"
test -s "$site/.vercel/output/static/proof/index.html"
test -s "$site/.vercel/output/static/sitemap.xml"
cp -R "$src/deploy/web/payment" "$site/.vercel/output/static/payment"
node "$src/deploy/web/payment-record.mjs" "$src" "$site/.vercel/output/static/payment/transaction.json"
cp "$src/deploy/web/routes.json" "$site/.vercel/output/config.json"
cd "$site"
export VERCEL_TELEMETRY_DISABLED=1
vercel link --yes --project fhish-qorechain
mv .vercel/output/static public
mv .vercel/output/config.json "$work/routes.json"
printf '%s\n' '{"framework":null,"buildCommand":null,"installCommand":null,"outputDirectory":"public"}' > vercel.json
vercel build --prod --yes
diff -qr public .vercel/output/static
cp "$work/routes.json" .vercel/output/config.json
vercel deploy --prod --prebuilt --yes --meta "fhishRevision=$revision"
# The deployment can be ready a few seconds before the production alias serves its HTML.
origin=https://fhish-qorechain.vercel.app
live_pages_match() {
  local page
  for page in "" docs proof; do
    curl --silent --show-error --fail --max-time 10 "$origin/$page" -o "$work/live-page.html" &&
      cmp -s "$site/public/${page:+$page/}index.html" "$work/live-page.html" || return 1
  done
}
for attempt in {1..12}; do
  if live_pages_match; then
    break
  fi
  if [[ $attempt == 12 ]]; then
    echo "Production alias has not served the deployed landing, docs and proof pages" >&2
    exit 1
  fi
  sleep 3
done
python3 "$src/deploy/web/check-static.py" "$origin"
node "$src/deploy/web/check.mjs"
