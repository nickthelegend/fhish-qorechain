#!/usr/bin/env bash
# Run on the amd64 VPS under /opt/hk/.build.lock with the Fhish engine sources.
set -euo pipefail
cd /opt/hk/fhish
test "$(uname -m)" = x86_64
free -m
mkdir -p runtime
docker run --rm --pull never --name fhish-engine-build --memory=3200m --memory-swap=6000m \
  --cpus=2 --ulimit core=0 -e CARGO_BUILD_JOBS=2 -v "$PWD/engine-src:/src:ro" \
  -v "$PWD/rustc-wrapper.sh:/rustc-wrapper.sh:ro" -v "$PWD/runtime:/out" node:24-alpine sh -ec '
    apk add --no-cache cargo rust build-base bash
    cd /src
    RUSTC_WRAPPER=/rustc-wrapper.sh CARGO_TARGET_DIR=/build cargo build --release --locked
    strip /build/release/fhish-engine -o /out/fhish-engine.new
    test "$(/out/fhish-engine.new custody-version)" = 1
    mv /out/fhish-engine.new /out/fhish-engine
  '
