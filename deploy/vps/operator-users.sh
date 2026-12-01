#!/usr/bin/env bash
# Run on the Diana VPS under its deployment lock. Preserve the active key set.
set -euo pipefail
cd /opt/hk/fhish
compose=(docker compose -f compose.yml -f compose.relayer.yml)
for i in 0 1 2; do
  account=fhish-node$i
  uid=$((32110+i))
  getent group "$account" >/dev/null || groupadd --gid "$uid" "$account"
  getent passwd "$account" >/dev/null || useradd --system --uid "$uid" --gid "$account" --no-create-home --shell /usr/sbin/nologin "$account"
  [[ $(id -u "$account") == "$uid" && $(id -G "$account") == "$uid" ]]
done
# Only public TFHE material may be exposed to every worker UID.
files=$(ls -A state/public | sort | xargs)
[[ "$files" == 'key_set.json public_key.bin server_key.bin' || "$files" == 'crs.bin key_set.json public_key.bin server_key.bin' ]]
chmod 0555 state/public
chmod 0444 state/public/{key_set.json,public_key.bin,server_key.bin}
if [[ -f state/public/crs.bin ]]; then chmod 0444 state/public/crs.bin; fi
for i in 0 1 2; do
  role=node$i
  chown -R "fhish-$role:fhish-$role" "state/$role"
  chmod 0700 "state/$role" "state/$role/keys" "state/$role/data"
  chmod 0400 "state/$role/signer" "state/$role/keys/"*
  "${compose[@]}" up -d --pull never --no-deps --wait --wait-timeout 150 "$role"
done
export FHISH_WATCHTOWER_REVISION=$(sha256sum watchtower.mjs watchtower-replay.mjs replay-epochs.mjs watchtower-workstation-diana.json | sha256sum | cut -c1-64)
install -d -o 32113 -g 32113 -m 700 state/watchtower
"${compose[@]}" up -d --pull never --no-deps --wait --wait-timeout 150 watchtower
