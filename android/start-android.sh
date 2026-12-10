#!/data/data/com.termux/files/usr/bin/bash
# Starts the site on your phone. Open  http://localhost:8000  in Chrome.
cd "$(dirname "$0")/.."
[ -d node_modules/express ] || npm install --omit=dev --no-audit --no-fund
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock   # keep running with the screen off
export PORT="${PORT:-8000}"
echo "Open http://localhost:$PORT in Chrome on this phone."
echo "Other devices on the same Wi-Fi can use the address printed below."
exec node server.js
