#!/usr/bin/env bash
# MIT · Copyright (c) 2026 Nivesh Gajengi
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$PWD"
mkdir -p .data dist-packages
scratch=$(mktemp -d "$repo/.data/examples.XXXXXX")
lock=""
cleanup() {
  rm -rf "$scratch"
  if [[ -n "$lock" && "$(cat "$lock/pid" 2>/dev/null || true)" == "$$" ]]; then
    rm -f "$lock/pid"
    rmdir "$lock"
  fi
}
trap cleanup EXIT
if [[ -d ../../.locks ]]; then
  lock="$(cd ../.. && pwd)/.locks/heavy"
  while ! mkdir "$lock" 2>/dev/null; do
    owner=$(cat "$lock/pid" 2>/dev/null || true)
    if [[ "$owner" =~ ^[0-9]+$ ]] && ! kill -0 "$owner" 2>/dev/null && [[ "$(cat "$lock/pid" 2>/dev/null)" == "$owner" ]]; then
      rm -f "$lock/pid"
      rmdir "$lock" 2>/dev/null || true
      continue
    fi
    sleep 30
  done
  echo "$$" > "$lock/pid"
fi
for package in solidity sdk; do (cd "packages/$package" && npm pack --quiet --pack-destination "$repo/dist-packages"); done
echo '{"name":"fhish-examples","private":true,"type":"module"}' > "$scratch/package.json"
store_args=()
store=$(sed -n 's/^storeDir: //p' "$repo/node_modules/.modules.yaml")
if [[ -n "$store" ]]; then store_args=(--store-dir "${store%/v[0-9]*}"); fi
(cd "$scratch" && pnpm add --ignore-workspace --prefer-offline "${store_args[@]}" "$repo"/dist-packages/fhish-{sdk,solidity}-0.1.0.tgz)
projects=("$@")
if [[ ${#projects[@]} == 0 ]]; then for p in examples/*/run.mjs; do projects+=("$(basename "$(dirname "$p")")"); done; fi
for slug in "${projects[@]}"; do
  [[ "$slug" != */* && -f "examples/$slug/run.mjs" ]]
  mkdir "$scratch/$slug"
  cp -R "examples/$slug/"{foundry.toml,package.json,src,test,run.mjs} "$scratch/$slug/"
  ln -s ../node_modules "$scratch/$slug/node_modules"
  (cd "$scratch/$slug" && forge test)
done
(cd packages/contracts && forge build --offline src/)
node scripts/example-operator.mjs "$scratch" "${projects[@]}"
