#!/usr/bin/env bash
# Fixed Linux compiler, generic CPU and locked TFHE dependencies. Run on a development machine.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
if [[ ${1:-} == --native ]]; then
  shift
  [[ $(uname -s) == Linux && $(rustc --version) == "rustc 1.96.1 "* ]]
  out=${1:?supply an output directory}
  mkdir -p "$out"
  out=$(cd "$out" && pwd)
  cd "$src"
  export CARGO_BUILD_JOBS=1 CARGO_INCREMENTAL=0 SOURCE_DATE_EPOCH=0 LC_ALL=C
  export RUSTC_WRAPPER=${RUSTC_WRAPPER:-"$src/../../deploy/vps/rustc-wrapper.sh"}
  export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-"$src/target"}
  export RUSTFLAGS="-C target-cpu=generic -C strip=symbols --remap-path-prefix=$src=/src --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$CARGO_TARGET_DIR=/build"
  cargo build --locked --release --bin fhish-engine --config 'profile.release.package.tfhe.opt-level=1'
  install "$CARGO_TARGET_DIR/release/fhish-engine" "$out/input-verifier"
  (cd "$out" && sha256sum input-verifier > input-verifier.sha256)
  exit
fi
out=${1:?usage: build-input-proof.sh OUTPUT_DIRECTORY}
mkdir -p "$out"
out=$(cd "$out" && pwd)
builder=rust@sha256:d99f7b31f49909348dc59b51f3c95d1efded1701ffb222f095aaab7de3c4abd8
docker run --rm --pull never --platform linux/amd64 --cpus 2 --memory 4g --memory-swap 4g \
  -e CARGO_TARGET_DIR=/build -e RUSTC_WRAPPER=/wrapper.sh -v "$src:/src:ro" \
  -v "$src/../../deploy/vps/rustc-wrapper.sh:/wrapper.sh:ro" -v "$out:/out" -w /src \
  "$builder" /src/build-input-proof.sh --native /out
