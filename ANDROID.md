# Run the site on an Android phone (no PC needed)

The whole site is plain Node.js, so it runs on a phone inside **Termux**. Afterwards you open it in Chrome at
`http://localhost:8000`. The on-device model ships inside the project, so the chatbot works with **no internet at all**.

## 1. Install Termux
Install **Termux from F-Droid** (<https://f-droid.org/packages/com.termux/>). The Play-Store copy is outdated and cannot install packages.

## 2. Get the project (one time)
**Option A – ZIP (no git needed).** On the phone, open this link in Chrome and let it download:
<https://github.com/Miteshreddy/tess/archive/refs/heads/main.zip>
(about 230 MB – the offline AI model is inside). Then in Termux:

```bash
termux-setup-storage                      # tap "Allow" – needed once
pkg update -y && pkg install -y unzip
cd ~ && unzip ~/storage/downloads/tess-main.zip
cd tess-main
bash android/termux-install.sh            # installs Node.js (needs internet once; the site's components are already in the folder)
```
If the zip file has another name, run `ls ~/storage/downloads` and use that name.

**Option B – git.**
```bash
pkg update -y && pkg install -y git
git clone https://github.com/Miteshreddy/tess.git
cd tess && bash android/termux-install.sh
```

## 3. Start it
```bash
bash android/start-android.sh
```
Leave Termux running (it keeps the phone awake with a wake-lock), then open **Chrome** and go to
**http://localhost:8000**. Other devices on the same Wi-Fi can use the address printed in Termux (`http://192.168.x.x:8000`).

Stop with `Ctrl+C`. Start again any time with the same command – **no internet needed after the one-time setup**.

## 4. Offline AI model (works with no network)
The small model **Titan Nano (SmolLM2 135M)** is already inside the project. The first time the server starts it unpacks
itself automatically – nothing to download. In **Today's Titans → AI assistant** pick the model tagged **OFFLINE**; it runs
inside Chrome with WebAssembly, so airplane mode is fine. (The first answer takes a few seconds while the model loads.)

**Coding questions:** in the AI assistant use the **Install** button for **Titan Coder (Gemma 3 1B, 870 MB)**. It downloads once
(needs internet and ~3 GB free RAM) and then answers coding questions offline. Or from Termux: `node tools/get-model.js coder`.
Open the site as `http://localhost:8000` in Chrome: if your phone supports WebGPU the model then runs on the GPU (label `OFFLINE · GPU`, much faster).
The bigger **Titan Coder Pro (3.8B, 2.3 GB)** needs a recent high-end phone with WebGPU and ~6 GB free RAM.

Want better general answers? Download the bigger chat model once (needs internet, ~390 MB, needs ~1.5 GB free RAM):
```bash
node tools/get-model.js mini     # SmolLM2 360M
```
Or sign in to Today's Titans as admin → **Admin → On-device models → Download**.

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
