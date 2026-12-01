#!/usr/bin/env bash
# Install public replay routes and the journal on an already provisioned Diana host.
set -euo pipefail
cd /opt/hk/fhish
exec 9>/opt/hk/.build.lock
flock 9
test -s state/public/server_key.bin && test -d state/coprocessor/data/ct
test -x proof-release/bin/fhish-input-verifier && test -x runtime/fhish-engine
install -d -m 0700 state/proof-checks
install -d -m 0700 -o 32114 -g 32114 state/proof-checks/journal
if [[ ! -f state/proof-checks/log.seed ]]; then
  test ! -e state/proof-checks/journal/checks.sqlite
  (umask 077; openssl rand -hex 32 > state/proof-checks/log.seed.new)
  chown 32114:32114 state/proof-checks/log.seed.new
  mv state/proof-checks/log.seed.new state/proof-checks/log.seed
fi
export FHISH_RELAYER_ENABLED=1
compose=(docker compose -f compose.yml -f compose.relayer.yml)
"${compose[@]}" up -d --no-deps --pull never --wait --wait-timeout 60 proof-checks
"${compose[@]}" up -d --no-deps --pull never --force-recreate --wait --wait-timeout 90 gateway
