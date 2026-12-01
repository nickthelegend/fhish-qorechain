#!/usr/bin/env bash
# On the Diana VPS, prepare public parameters without touching the active TFHE store.
set -euo pipefail
cd /opt/hk/fhish
stage="$PWD/proof-release"
install -d -m 0755 "$stage/public"
if [[ ! -s "$stage/public/crs.bin" ]]; then
  tmp=$(mktemp -d "$stage/public/.crs.XXXXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  chown 1000:1000 "$tmp"
  docker run --rm --pull never --network none --user 1000:1000 --read-only --cap-drop ALL \
    --memory 384m --memory-swap 384m --cpus 1 -e RAYON_NUM_THREADS=1 \
    -v "$PWD/state/public/public_key.bin:/input/public_key.bin:ro" \
    -v "$stage/bin/fhish-input-verifier:/verifier:ro" -v "$tmp:/output" node:24-alpine \
    /verifier input-crs --public-key /input/public_key.bin --out /output/crs.bin
  # Never rotate pinned parameters on retry or concurrent invocation.
  ln "$tmp/crs.bin" "$stage/public/crs.bin" || test -s "$stage/public/crs.bin"
fi
docker run --rm -i --pull never --network none --read-only --cap-drop ALL \
  -v "$PWD/state/public:/input:ro" -v "$stage/public/crs.bin:/crs.bin:ro" \
  -w /repo/packages/node fhish-diana:local node --input-type=module - > "$stage/public/key_set.json.new" <<'JS'
import fs from "node:fs";
import {keccak256} from "viem";
const epoch=JSON.parse(fs.readFileSync("/input/key_set.json"));
if (epoch.client_key_kept || epoch.input_proof && epoch.input_proof !== "fhish-tfhe-zkv2-1") throw Error("Unexpected source epoch");
for (const [field,file] of [["compact_key_keccak256","/input/public_key.bin"],["crs_keccak256","/crs.bin"]]) {
  const hash=keccak256(fs.readFileSync(file));
  if (epoch[field] && epoch[field] !== hash) throw Error("Existing pin differs for "+field);
  epoch[field]=hash;
}
epoch.input_proof="fhish-tfhe-zkv2-1";
console.log(JSON.stringify(epoch,null,2));
JS
mv "$stage/public/key_set.json.new" "$stage/public/key_set.json"
