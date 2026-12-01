#!/usr/bin/env bash
# On the amd64 VPS, stage the pinned Cargo project in proof-release/engine first.
set -euo pipefail
cd /opt/hk/fhish/proof-release
test "$(uname -m)" = x86_64
free -h
mkdir -p bin
docker run --rm --pull never --cpus 1.5 --memory 2700m --memory-swap 6900m --ulimit core=0 \
  -e CARGO_BUILD_JOBS=1 -e RAYON_NUM_THREADS=1 -v "$PWD/engine:/src:ro" \
  -v "$PWD/wrapper.sh:/wrapper.sh:ro" -v "$PWD/bin:/out" node:24-alpine sh -ec '
    apk add --no-cache cargo rust build-base bash
    cd /src
    export RUSTC_WRAPPER=/wrapper.sh CARGO_TARGET_DIR=/build
    cargo test --locked --release --config "profile.release.package.tfhe.opt-level=1" -- --test-threads=1
    strip /build/release/fhish-engine -o /out/fhish-input-verifier.new
    chmod 755 /out/fhish-input-verifier.new
    mv /out/fhish-input-verifier.new /out/fhish-input-verifier
  '
