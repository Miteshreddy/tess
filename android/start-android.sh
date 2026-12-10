#!/data/data/com.termux/files/usr/bin/bash
# Starts the site on your phone and keeps it running with the screen off / phone locked (on battery too).
# Open  http://localhost:8000  in Chrome. Stop with Ctrl+C.
cd "$(dirname "$0")/.."
[ -d node_modules/express ] || npm install --omit=dev --no-audit --no-fund
# Wake lock: keeps the CPU and Wi-Fi awake while the screen is off, so other devices can still reach the site.
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
export PORT="${PORT:-8000}"
echo "Keep Termux open in the background (do not swipe it away). Lock the screen any time - the site keeps running."
stop=0; child=
trap 'stop=1; [ -n "$child" ] && kill "$child" 2>/dev/null; wait "$child" 2>/dev/null; command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock; exit 0' INT TERM HUP
# Watchdog: if Android stops the server, start it again automatically.
while [ "$stop" = 0 ]; do
  node server.js &
  child=$!
  wait "$child"
  [ "$stop" = 1 ] && break
  echo "Server stopped - restarting in 3 seconds (Ctrl+C to quit)..."
  sleep 3
done
