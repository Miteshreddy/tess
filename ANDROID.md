# Run the site on an Android phone (no PC needed)

The whole site is plain Node.js, so it runs on a phone inside **Termux**. Afterwards you open it in Chrome at
`http://localhost:8000`. The on-device model ships inside the project, so the chatbot works with **no internet at all**.

## Fastest way (one paste, no storage permission)
In Termux, paste this whole line once. It downloads, installs and starts everything, then prints the **IP address and port** to type on other devices:

```bash
pkg update -y && pkg install -y curl unzip && curl -L -o tess.zip https://github.com/Miteshreddy/tess/archive/refs/heads/main.zip && unzip -q -o tess.zip && cd tess-main && bash android/termux-install.sh && bash android/start-android.sh
```
Next time just run: `cd ~/tess-main && bash android/start-android.sh`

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

## 4. AI that runs on the phone itself (best model for a modern phone)
Two ways, both use the phone's own hardware and both work with no internet after the one-time download:

### A. Phone AI engine (recommended) – llama.cpp on the phone's processor
`termux-install.sh` already installed `llama-cpp`. In Today's Titans → **AI assistant** you will see an **Install AI models** box:

| Model | Size | Good for |
|---|---|---|
| **Titan Phone Coder** (Phi-4 mini 3.8B) | 2.3 GB | Strong at code, fast (roughly 10–20 tokens/s on a Snapdragon 8 Gen 3). **Start with this.** |
| **Titan Max Coder** (Gemma 3 12B) | 7 GB | Best answers for hard problems, slower (~3–5 tokens/s). Needs ~10 GB free RAM – close every other app first; on a 12 GB phone it may be killed by Android, so use it only if Phone Coder is not good enough. |

Tap **Install** (admin only) – it downloads once and resumes if your connection drops, then starts by itself
(label *HOST · FAST*). If the box shows **Phone AI engine → Turn on**, tap it once; it installs llama.cpp for you.
Because the model runs on the phone, **every device on the same Wi-Fi that opens the site gets these answers too**.

**Important on Android 12+ (OnePlus 13R runs Android 15):** the system can kill Termux's background programs.
Turn on *Settings → About device → tap Build number 7× → Developer options → **Disable child process restrictions***
(on some versions: *Disable phantom process killing*). Also set battery for Termux to *Unrestricted*.

### B. Browser model on the phone's GPU
Open the site as `http://localhost:8000` in Chrome. Models marked **OFFLINE · GPU** (e.g. *Titan Coder*, *Titan Coder Pro*) then run on the
phone's GPU through WebGPU. This does not work on a plain `http://192.168.x.x` address (browsers turn WebGPU off there).

*Other engines:* if you run Ollama or another llama.cpp server yourself, the site auto-detects it
(`OLLAMA_HOST` / `LOCAL_OAI_HOST` change the address) and lists its models as *HOST · FAST* too.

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
