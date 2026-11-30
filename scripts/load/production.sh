#!/usr/bin/env bash
# MIT · Copyright (c) 2026 Nivesh Gajengi
set -eu
cd "$(dirname "$0")/../.."
lock="${FHISH_HEAVY_LOCK:-$(cd ../.. && pwd)/.locks/heavy}"
mkdir -p "$(dirname "$lock")"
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
release() {
  if [[ "$(cat "$lock/pid" 2>/dev/null || true)" == "$$" ]]; then rm -f "$lock/pid"; rmdir "$lock"; fi
}
trap release EXIT
case "${1:-all}" in
  vector-create|vector-check) node scripts/load/determinism.mjs "$1" "${2:?supply the public vector path}" ;;
  foundry) node packages/node/test/production/forge.mjs ;;
  engine) node --test packages/node/test/production/engine.test.mjs ;;
  services|apps|gas|watchtower)
    (cd packages/contracts && forge build --offline src/ test/production/LoadOps.sol)
    node --test --test-name-pattern="^${1}$" packages/node/test/production/stack.test.mjs ;;
  all)
    node packages/node/test/production/forge.mjs
    (cd packages/contracts && forge build --offline src/ test/production/LoadOps.sol)
    node --test --test-concurrency=1 packages/node/test/production/*.test.mjs ;;
  *) echo "usage: $0 [all|foundry|engine|services|apps|gas|watchtower]" >&2; exit 2 ;;
esac
