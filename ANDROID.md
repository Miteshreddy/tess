# Run the site on an Android phone (no PC needed)

The whole site is plain Node.js, so it runs on a phone inside **Termux**. Afterwards you open it in Chrome at
`http://localhost:8000`. Once the on-device model is downloaded the chatbot works with **no internet at all**.

## 1. Install Termux
Install **Termux from F-Droid** (<https://f-droid.org/packages/com.termux/>). The Play-Store copy is outdated and cannot install packages.

## 2. Get the project (one time, needs internet)
Open Termux and paste:

```bash
pkg update -y && pkg install -y git
git clone -b claude/nice-brown-joit02 https://github.com/Miteshreddy/tess.git
cd tess
bash android/termux-install.sh
```

`termux-install.sh` installs Node.js and the project's components (everything is pure JavaScript – no compiling).

## 3. Start it
```bash
bash android/start-android.sh
```
Leave Termux running (it keeps the phone awake with a wake-lock), then open **Chrome** and go to
**http://localhost:8000**. Other devices on the same Wi-Fi can use the address printed in Termux (`http://192.168.x.x:8000`).

Stop with `Ctrl+C`. Start again any time with the same command – no internet needed.

## 4. Offline AI model (works with no network)
Download a small model once (needs internet; the weights are ~180–390 MB):

```bash
node tools/get-model.js nano     # SmolLM2 135M  – fastest, any phone
node tools/get-model.js mini     # SmolLM2 360M  – better answers, ~1.5 GB free RAM
```
Or sign in to Today's Titans as admin → **Admin → On-device models → Download**.

Then in **AI assistant** choose the model tagged **OFFLINE**. It runs inside Chrome with WebAssembly, so airplane mode is fine.
(The first answer takes a few seconds while the model loads into memory.)

*Bigger local models (optional):* if you install `llama.cpp` or Ollama in Termux and run its server, the site auto-detects it
(`OLLAMA_HOST` / `LOCAL_OAI_HOST` environment variables change the address) and lists its models in the chatbot.

## Tips & troubleshooting
| Problem | Fix |
|---|---|
| Site stops when you leave Termux | Swipe Termux's notification → **Acquire wakelock**, and set Android battery → Termux → **Unrestricted**. |
| `EADDRINUSE` / port busy | `pkill node` then start again, or `PORT=8080 bash android/start-android.sh`. |
| `npm install` fails | Check internet, run `pkg upgrade -y`, then `bash android/termux-install.sh` again. |
| On-device answer is slow | Use the **nano** model, close other apps, keep the phone plugged in. |
| Want to add or reset users | Stop the server, then `node tools/users.js list` / `add <name>` / `passwd <name>`. Admins can also do this inside the site. |
| Update to a newer version | `git pull` then `npm install --omit=dev`. |

Your data (users, chats, uploads, downloaded models) lives in the `data/` folder inside the project.
