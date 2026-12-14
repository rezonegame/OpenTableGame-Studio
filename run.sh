#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(uname -s)" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) echo "OpenCard requires macOS or Linux." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  arm64|aarch64) cpu=arm64 ;;
  x86_64|amd64) cpu=x64 ;;
  *) echo "Unsupported CPU: $(uname -m)" >&2; exit 1 ;;
esac
node="./runtime/$os-$cpu/node"
if [ -f "$node" ]; then
  [ -x "$node" ] || chmod u+x "$node" || :
elif command -v node >/dev/null; then
  node=node
else
  echo "Missing runtime: $os-$cpu. Please use the matching OpenCard package." >&2; exit 1
fi
case "${1:-start}" in
  start) export OPENCARD_LAUNCH=1; exec "$node" server/server.mjs ;;
  update) exec "$node" scripts/update.mjs ;;
  import) exec "$node" scripts/import-legacy-data.mjs ;;
  *) exit 2 ;;
esac
