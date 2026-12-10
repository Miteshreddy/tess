#!/data/data/com.termux/files/usr/bin/bash
# One-time setup inside Termux (https://f-droid.org/packages/com.termux/)
set -e
pkg update -y
pkg install -y nodejs git
termux-setup-storage || true
cd "$(dirname "$0")/.."
npm install --omit=dev --no-audit --no-fund
echo
echo "Done. Start the site with:   bash android/start-android.sh"
