#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -x .runtime/node/bin/node ]; then
  PATH="$PWD/.runtime/node/bin:$PATH"
  export PATH
fi
export NEXT_TELEMETRY_DISABLED=1
if ! command -v node >/dev/null 2>&1; then
  echo 'Install Node.js 22.13+ or 24 LTS, then run this script again.' >&2
  exit 1
fi
if [ ! -d node_modules ]; then npm ci; fi
if [ "${1:-dev}" = production ]; then
  npm run build
  exec npm start
fi
exec npm run dev
