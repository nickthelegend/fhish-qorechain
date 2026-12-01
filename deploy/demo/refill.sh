#!/usr/bin/env bash
# Run on the signing workstation. Only public addresses and receipts cross SSH.
set -euo pipefail
cd "$(dirname "$0")/../.."
remote=(ssh -i "$HOME/.ssh/hackathon_vps" -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes root@201.18.198.162)
day=$(date -u +%F)
# A date-limited scheduler can invoke this before or after the judging day.
if [[ -n "${FHISH_REFILL_UTC_DAY:-}" && "$day" != "$FHISH_REFILL_UTC_DAY" ]]; then
  exit 0
fi
if [[ ! -s ".data/demo-funding/$day.receipt" ]]; then
  "${remote[@]}" 'cd /opt/hk/fhish/demo && docker compose run --rm --no-deps -T sessions node deploy/demo/prepare.mjs inventory' | node deploy/demo/fund.mjs
fi
"${remote[@]}" 'cd /opt/hk/fhish/demo && flock .prepare.lock docker compose run --rm --no-deps -T sessions node deploy/demo/prepare.mjs'
