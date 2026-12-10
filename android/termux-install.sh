#!/data/data/com.termux/files/usr/bin/bash
# One-time setup inside Termux (https://f-droid.org/packages/com.termux/)
set -e
pkg update -y
pkg install -y nodejs
pkg install -y llama-cpp || echo "(llama-cpp could not be installed now – you can turn it on later inside the site)"
termux-setup-storage || true
cd "$(dirname "$0")/.."
[ -d node_modules/express ] || npm install --omit=dev --no-audit --no-fund   # components already ship inside the folder
echo
echo "Done. Start the site with:   bash android/start-android.sh"
