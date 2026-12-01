#!/bin/bash
# tfhe publishes C and wasm libraries too. This service links only the Rust library.
compiler=$1
shift
if [[ " $* " == *" --crate-name tfhe "* ]]; then
  args=()
  while (($#)); do
    if [[ $1 == --crate-type && ( $2 == staticlib || $2 == cdylib ) ]]; then shift 2; continue; fi
    args+=("$1")
    shift
  done
  exec "$compiler" "${args[@]}"
fi
exec "$compiler" "$@"
