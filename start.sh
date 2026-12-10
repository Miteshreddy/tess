#!/usr/bin/env bash
# Start the site on Linux / macOS / Termux:  ./start.sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js is required (https://nodejs.org). On Android/Termux: pkg install nodejs"; exit 1; }
[ -d node_modules/express ] || npm install --omit=dev --no-audit --no-fund || exit 1
export PORT="${PORT:-8000}"
exec node server.js
