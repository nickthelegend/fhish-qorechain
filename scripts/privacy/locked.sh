#!/usr/bin/env bash
# MIT · Copyright (c) 2026 Nivesh Gajengi
set -eu
cd "$(dirname "$0")/../.."
lock="$(cd ../.. && pwd)/.locks/heavy"
while ! mkdir "$lock" 2>/dev/null; do
  pid=$(cat "$lock/pid" 2>/dev/null || true)
  if [[ "$pid" =~ ^[1-9][0-9]*$ ]] && ! kill -0 "$pid" 2>/dev/null && [[ "$(cat "$lock/pid" 2>/dev/null)" == "$pid" ]]; then
    rm -f "$lock/pid" && rmdir "$lock" && continue
  fi
  sleep 30
done
echo "$$" > "$lock/pid"
release() {
  if [[ "$(cat "$lock/pid" 2>/dev/null || true)" == "$$" ]]; then
    rm -f "$lock/pid"
    rmdir "$lock"
  fi
}
trap release EXIT
"$@"
