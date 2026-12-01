#!/usr/bin/env bash
# Run from the signing workstation under scripts/privacy/locked.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
host=root@201.18.198.162
ssh_args=(-o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o ConnectTimeout=12 -i "$HOME/.ssh/hackathon_vps")
remote=(ssh "${ssh_args[@]}" "$host")
stage=$("${remote[@]}" 'cd /opt/hk/fhish/demo && test -d code && test -s state/demo.sqlite && test -s ../diana.json && docker image inspect fhish-diana:local >/dev/null && mktemp -d /opt/hk/fhish/demo/.refill-release.XXXXXXXX')
[[ "$stage" =~ ^/opt/hk/fhish/demo/\.refill-release\.[a-zA-Z0-9]+$ ]]
trap '"${remote[@]}" "rm -rf -- $stage" || true' EXIT
"${remote[@]}" "mkdir -m 0755 $stage/code"
scp "${ssh_args[@]}" deploy/demo/{budget,chain,journal,pool,prepare,provision-refill,refill,server,transactions,wallet}.mjs "$host:$stage/code/"
scp "${ssh_args[@]}" deploy/demo/compose.yml deploy/vps/gateway.mjs "$host:$stage/"
address=$("${remote[@]}" bash -s -- "$stage" <<'REMOTE'
set -eu
cd /opt/hk/fhish/demo
stage=$1
chmod 0644 "$stage"/code/*.mjs "$stage/gateway.mjs"
docker compose --project-directory "$PWD" -f "$stage/compose.yml" config --quiet
install -d -m 0700 -o 1000 -g 1000 refill-state
flock .refill-init.lock docker run --rm --network none --pull never --log-driver none \
  --memory 192m --memory-swap 192m \
  --user 0 --ulimit core=0 --mount type=bind,src="$PWD",dst=/install \
  --mount type=bind,src="$stage/code",dst=/repo/deploy/demo,readonly \
  fhish-diana:local node /repo/deploy/demo/provision-refill.mjs
REMOTE
)
[[ "$address" =~ ^0x[[:xdigit:]]{40}$ ]] || { echo 'Expected one VPS public address' >&2; exit 1; }
node deploy/demo/fund.mjs "$address"
"${remote[@]}" flock /opt/hk/.build.lock bash -s -- "$stage" <<'REMOTE'
set -eu
cd /opt/hk/fhish/demo
stage=$1
mv "$stage"/code/*.mjs code/
mv "$stage/compose.yml" ./compose.yml
mv "$stage/gateway.mjs" ../gateway.mjs
docker compose up -d --pull never --force-recreate sessions refill
cd ..
docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --no-deps --force-recreate --wait gateway
REMOTE
node deploy/demo/verify-refill.mjs "$address" --wait
