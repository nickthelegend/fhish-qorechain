#!/usr/bin/env bash
# Build on a development machine with this cached Linux/amd64 Rust toolchain.
# A fixed source path, linker, target CPU, Cargo.lock and stripped output are used in each clean build.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
out=${1:?usage: build-input-proof.sh OUTPUT_DIRECTORY}
mkdir -p "$out"
out=$(cd "$out" && pwd)
builder=rust@sha256:d99f7b31f49909348dc59b51f3c95d1efded1701ffb222f095aaab7de3c4abd8
docker run --rm --pull never --platform linux/amd64 --cpus 2 --memory 4g --memory-swap 4g \
  -e CARGO_BUILD_JOBS=1 -e CARGO_INCREMENTAL=0 -e SOURCE_DATE_EPOCH=0 -e LC_ALL=C \
  -e CARGO_TARGET_DIR=/build -e RUSTFLAGS='-C target-cpu=x86-64 -C strip=symbols' \
  -v "$src:/src:ro" -v "$out:/out" -w /src "$builder" sh -ec '
    cargo build --locked --release --bin fhish-engine --config "profile.release.package.tfhe.opt-level=1"
    install /build/release/fhish-engine /out/input-verifier
    cd /out && sha256sum input-verifier > input-verifier.sha256
  '
