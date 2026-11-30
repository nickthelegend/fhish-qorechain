#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
temp=$(mktemp -d)
trap 'chmod -R u+w "$temp"; rm -rf "$temp"' EXIT
export FIXTURE="$temp/messages.json" FHISH_WASM="$here/../../artifacts/fhish_native.wasm"
node "$here/fixture.mjs"
mod=$(go mod download -json github.com/CosmWasm/wasmvm/v2@v2.3.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["Dir"])')
cp -R "$mod" "$temp/wasmvm"
chmod u+w "$temp/wasmvm"
cp "$here/settlement_test.go" "$temp/wasmvm/fhish_meter_test.go"
cd "$temp/wasmvm"
go test -count=1 -mod=readonly -p 2 -run '^TestFhishMeter$' -v .
