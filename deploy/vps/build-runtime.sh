#!/usr/bin/env bash
# Assemble the image from committed source, compiler ABIs and the VPS-built engine.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  "") image=fhish-diana:local ;;
  --proven-coprocessor) image=fhish-diana-proven:local ;;
  *) exit 2 ;;
esac
host=root@201.18.198.162
remote=/opt/hk/fhish
ssh_args=(-i "$HOME/.ssh/hackathon_vps" -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes)
ssh "${ssh_args[@]}" "$host" "mkdir -p $remote/runtime-src/packages/contracts/out"
git archive HEAD -- deploy/vps/Dockerfile deploy/vps/worker.mjs packages/node/package.json packages/node/src \
  package.json pnpm-lock.yaml pnpm-workspace.yaml cosmos/package.json cosmos/package-lock.json cosmos/{wallet,transport,window}.mjs scripts/privacy/custody-node.mjs |
  ssh "${ssh_args[@]}" "$host" "tar -xf - -C $remote/runtime-src"
# Ship only the contract ABIs consumed by the workers.
for name in FhishExecutor FhishCommittee FhishSettlement FhishDecryptionOracle SealKeyRegistry; do
  mkdir_cmd="mkdir -p $remote/runtime-src/packages/contracts/out/$name.sol"
  node -e 'console.log(JSON.stringify({abi:require("./packages/contracts/out/"+process.argv[1]+".sol/"+process.argv[1]+".json").abi}))' "$name" |
    ssh "${ssh_args[@]}" "$host" "$mkdir_cmd && cat > $remote/runtime-src/packages/contracts/out/$name.sol/$name.json"
done
ssh "${ssh_args[@]}" "$host" "cd $remote && cp runtime/fhish-engine runtime-src/ && flock /opt/hk/.build.lock docker build --pull=false -t $image -f runtime-src/deploy/vps/Dockerfile runtime-src > /opt/hk/fhish-runtime-build.log 2>&1"
