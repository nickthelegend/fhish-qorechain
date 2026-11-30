#!/usr/bin/env bash
# Start a private, single-validator QoreChain for the transport and gas test.
# The caller supplies a fresh data directory and a public address to fund at genesis.
set -euo pipefail
umask 077
dir=${1:?fresh local QoreChain data directory}
sender=${2:?public qor1 test address}
bin=${QORECHAIND:-qorechaind}
chain=qorechain-devnet
test ! -e "$dir/config/genesis.json"
q() { "$bin" "$@" --home "$dir"; }
q init fhish --chain-id "$chain" >/dev/null 2>&1
q keys add validator --keyring-backend test >/dev/null 2>&1
validator=$(q keys show validator -a --keyring-backend test)
q genesis add-genesis-account "$validator" 100000000000000uqor
q genesis add-genesis-account "$sender" 1000000000000uqor
q genesis gentx validator 10000000000000uqor --chain-id "$chain" --keyring-backend test >/dev/null
q genesis collect-gentxs >/dev/null 2>&1
python3 - "$dir" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])/"config/config.toml"
s=p.read_text().replace('timeout_commit = "5s"', 'timeout_commit = "1s"')
s=s.replace('laddr = "tcp://0.0.0.0:26656"', 'laddr = "tcp://127.0.0.1:27656"')
p.write_text(s)
p=Path(sys.argv[1])/"config/app.toml"
p.write_text(p.read_text().replace('address = "tcp://localhost:1317"', 'address = "tcp://127.0.0.1:14317"'))
PY
exec "$bin" start --home "$dir" --api.enable --rpc.laddr tcp://127.0.0.1:27657 --minimum-gas-prices 0.1uqor
