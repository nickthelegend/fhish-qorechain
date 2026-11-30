#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CARGO_TARGET_DIR:?set CARGO_TARGET_DIR to an absolute build directory}"
export RUSTFLAGS="-C target-cpu=mvp -C link-arg=-zstack-size=1048576"
cargo build --locked --lib --release --target wasm32-unknown-unknown
mkdir -p artifacts
wasm-opt "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/fhish_native.wasm" \
  -O2 --enable-bulk-memory --llvm-memory-copy-fill-lowering --strip-debug --strip-producers \
  -o artifacts/fhish_native.wasm
(cd artifacts && shasum -a 256 fhish_native.wasm > checksums.txt)
