#!/usr/bin/env bash
# Bring up the Fhish relayer in Docker against a fresh local devchain, deploy, and start every service.
#   scripts/docker-up.sh            (FHISH_ENABLE_DRILL=1 to allow the fraud-proof drill endpoint)
#   scripts/docker-up.sh down       (each service's state stays in its volume until the next up, which starts fresh)
# Local only: account keys come from the public test mnemonic. For diana, accounts come from .env (docs/DEPLOY.md).
set -euo pipefail
cd "$(dirname "$0")/.."
P=${FHISH_DOCKER_PROJECT:-fhish-qore}
if [ "${1:-}" = "down" ]; then shift; docker compose -p "$P" --profile watch down "$@"; exit 0; fi
(cd packages/contracts && forge build >/dev/null)
if [ "${FHISH_REUSE_RELAYER:-0}" = 1 ]; then
  docker image inspect fhish-relayer:local >/dev/null
else
  docker build -q -t fhish-relayer:local -f docker/Dockerfile . >/dev/null
fi
docker compose -p "$P" --profile watch down >/dev/null 2>&1 || true
for v in deployments coprocessor node0 node1 node2 watchtower; do docker volume rm -f "${P}_fhish-$v" >/dev/null; done
docker compose -p "$P" up -d devchain
until curl -s -m 2 -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' http://127.0.0.1:8645 | grep -q result; do sleep 1; done
# keys (dealer ceremony, already sealed per node) and the deployment, from the host against the containerised devchain
node packages/node/src/setup.mjs --network local >/dev/null
rm -rf .data/local/coprocessor .data/local/node0 .data/local/node1 .data/local/node2 .data/local/watchtower
node packages/node/src/deploy.mjs --network local | tail -1
# fill each service's volume with only its own files (tar over stdin: no bind mounts)
fill() { # volume, then paths relative to .data/local
  local vol="${P}_$1"; shift
  docker volume create "$vol" >/dev/null
  tar -C .data/local -cf - "$@" | docker run --pull=never --rm -i -v "$vol:/d" --entrypoint tar fhish-relayer:local -C /d -xf -
}
fill fhish-coprocessor keys/tfhe/server_key.bin keys/tfhe/public_key.bin keys/coprocessor.mldsa.seed
for i in 0 1 2; do fill "fhish-node$i" keys/tfhe/server_key.bin keys/tfhe/key_set.json "keys/node$i/shares.sealed" "keys/node$i/kem.seed" "keys/node$i/mldsa.seed"; done
fill fhish-watchtower keys/tfhe/server_key.bin
docker volume create "${P}_fhish-deployments" >/dev/null
tar -C deployments -cf - local.json | docker run --pull=never --rm -i -v "${P}_fhish-deployments:/d" --entrypoint tar fhish-relayer:local -C /d -xf -
# relayer account keys into this shell only (never echoed)
eval "$(node -e '
import("./packages/node/src/deploy.mjs").then(({ accountKeys }) => {
  const k = accountKeys("local");
  for (const [r, v] of [["COPROCESSOR", k.coprocessor], ["NODE0", k.node0], ["NODE1", k.node1], ["NODE2", k.node2], ["WATCHER", k.watcher]])
    console.log(`export FHISH_${r}_KEY=${v}`);
});')"
docker compose -p "$P" up -d coprocessor node0 node1 node2
for p in 8701 8710 8711 8712; do
  for _ in $(seq 1 60); do curl -s -m 2 http://127.0.0.1:$p/status | grep -q '"' && break; sleep 1; done
done
docker compose -p "$P" ps --format '{{.Service}}: {{.Status}}'
echo "relayer up: coprocessor :8701, nodes :8710-8712, devchain :8645"
