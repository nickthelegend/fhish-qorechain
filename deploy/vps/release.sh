#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
remote=root@201.18.198.162
ssh_args=(-i "$HOME/.ssh/hackathon_vps" -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes)
ssh "${ssh_args[@]}" "$remote" 'install -d -m 700 /opt/hk/fhish'
rsync -az -e "ssh -i $HOME/.ssh/hackathon_vps -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes" \
  deploy/vps/{compose.yml,compose.relayer.yml,gateway.mjs,worker.mjs,audit-custody.py,watchtower.mjs,replay-epochs.mjs,operator-users.sh,proof-services.sh} packages/node/src/{proof-checks,proof-log}.mjs deploy/web/payment/diana.mjs deployments/diana.json docs/proof/{diana-e2e,watchtower-workstation-diana}.json "$remote:/opt/hk/fhish/"
rsync -az -e "ssh -i $HOME/.ssh/hackathon_vps -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes" \
  packages/node/src/watchtower.mjs "$remote:/opt/hk/fhish/watchtower-replay.mjs"
ssh "${ssh_args[@]}" "$remote" 'cd /opt/hk/fhish && if test -f state/.provisioned; then flock /opt/hk/.build.lock bash operator-users.sh; fi'
ssh "${ssh_args[@]}" "$remote" 'cd /opt/hk/fhish && if test -s proof-release/bin/fhish-input-verifier; then bash proof-services.sh; else flock /opt/hk/.build.lock docker compose -f compose.yml up -d --pull never --force-recreate --wait --wait-timeout 90 gateway; fi'
