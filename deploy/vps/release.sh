#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
remote=root@201.18.198.162
ssh_args=(-i "$HOME/.ssh/hackathon_vps" -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes)
ssh "${ssh_args[@]}" "$remote" 'install -d -m 700 /opt/hk/fhish'
rsync -az -e "ssh -i $HOME/.ssh/hackathon_vps -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes" \
  deploy/vps/{compose.yml,compose.relayer.yml,gateway.mjs,worker.mjs,audit-custody.py} deploy/web/payment/diana.mjs deployments/diana.json docs/proof/diana-e2e.json "$remote:/opt/hk/fhish/"
ssh "${ssh_args[@]}" "$remote" 'cd /opt/hk/fhish && flock /opt/hk/.build.lock docker compose -f compose.yml up -d --pull never --force-recreate --wait --wait-timeout 90 gateway'
