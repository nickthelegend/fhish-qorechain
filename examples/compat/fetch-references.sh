#!/usr/bin/env bash
# Fetch the immutable source objects the compatibility compiler reads.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
refs=${FHISH_REFS:-"$(cd "$root/../../.." && pwd)/refs-fhe"}
mkdir -p "$refs"
refs=$(cd "$refs" && pwd)
case "$refs/" in "$root/"*) echo 'Choose a reference directory outside the Fhish repository.' >&2; exit 1;; esac
fetch() {
  local repo=$1 rev=$2 dir="$refs/${1##*/}"
  if [[ ! -e "$dir" ]]; then
    git clone --no-checkout --filter=blob:none --depth 1 "https://github.com/$repo.git" "$dir"
  fi
  if ! git -C "$dir" cat-file -e "$rev^{commit}" 2>/dev/null; then
    git -C "$dir" fetch --depth 1 "https://github.com/$repo.git" "$rev"
  fi
  git -C "$dir" cat-file -e "$rev^{commit}"
}
fetch zama-ai/forge-fhevm 062a5f037618206179addae3ef86f7d47a38ce18
fetch FhenixProtocol/fhenix-confidential-contracts 9eb5f46b686fbf2070cbe2caf4704fa959102e6e
fetch OpenZeppelin/openzeppelin-confidential-contracts d9927bebaa0ac90717a13f0b4db3022346365afd
