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
inputs=(deploy/web packages/dashboard packages/sdk/src packages/engine/build-input-cli.mjs packages/engine/input_proof.mjs packages/node/src/{lib,shared,proof-log}.mjs packages/contracts/src packages/solidity deployments/diana.json deployments/diana-original.json docs/use-cases TESTING.md packages/node/src/usecases/scenarios.mjs docs/DEPLOY.md docs/THREAT_MODEL.md docs/proof examples)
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
    ./node_modules/.bin/vite build --configLoader runner --outDir "$site/.vercel/output/static"
)
test -s "$site/.vercel/output/static/index.html"
test -s "$site/.vercel/output/static/docs/index.html"
cp -R "$src/deploy/web/payment" "$site/.vercel/output/static/payment"
mkdir -p "$site/.vercel/output/static/proof"
cp "$src/docs/proof/"{hosted-payments-original,hosted-payments-capped,custody-diana,custody-ceremony,public-replay-diana,watchtower-epochs-diana,watchtower-workstation-diana,dealer-rehearsal-diana,dealer-rehearsal-anchor-diana,proof-checkpoint-diana}.json "$site/.vercel/output/static/proof/"
if [[ -f "$src/docs/proof/input-verifier-diana.json" ]]; then
  cp "$src/docs/proof/"{input-policy-diana.json,input-verifier-diana.json,input-verifier-diana.json.proven.bin,input-verifier-diana.json.ordinary.bin} "$site/.vercel/output/static/proof/"
fi
node "$src/packages/engine/build-input-cli.mjs" "$site/.vercel/output/static/proof/input_proof.mjs"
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
node "$repo/deploy/web/check.mjs"
