# Tessellator portal + Today's Titans

A pixel-matched clone of the student portal. Behind the *Today's Titans* page sits a locked, private workspace:
global chat, direct messages, file sharing, an AI assistant with switchable models (cloud APIs or an offline on-device model),
and an admin panel.

## Run it
| Where | How |
|---|---|
| **Windows** | Double-click **`start.bat`** (installs Node.js through winget if missing, installs components, opens the browser) |
| **Android** | See [ANDROID.md](ANDROID.md) |
| **Linux / macOS** | `./start.sh` |
| Any | `npm install --omit=dev && npm start` → <http://localhost:8000> |

Port `8000` by default (`PORT=…` to change). Needs Node.js 18+ (22 recommended).

## How the site behaves
* The portal login is a gate. Wrong passwords – and the secret phrase its first two times – answer *"Wrong password"*; the third correct entry opens the portal.
  Only SHA-256 of the phrase is stored (`lib/config.js`, override with `GATE_PHRASE`). Failed attempts are never logged.
* Every page shows `Log out (JITESH YADAV KMIT)` (`DISPLAY_NAME` env var changes it).
* **Today's Titans**: triple-click the page heading to open the private workspace, sign in with a member account.
  `Esc` `Esc` hides it instantly; the lock button signs out. Workspace code is only sent to signed-in members.
* Members: seeded accounts `admin`, `reds`, `yogi`, `jai`. **Only the admin can create users** (Admin → Users) – there is no public sign-up.
  Command line: `node tools/users.js list|add|passwd|disable|remove` (stop the server first).
* **AI assistant**: admin adds provider API keys (OpenAI, Anthropic, Groq, OpenRouter, Gemini, Mistral, Together, Cerebras, xAI, NVIDIA, any OpenAI-compatible URL, Ollama, llama.cpp). Models are discovered automatically and refreshed on every page load and every few minutes. Keys never reach browsers.
  Env seeding for headless installs: `GROQ_API_KEYS`, `OPENROUTER_API_KEYS`, `OPENAI_API_KEYS`, `GEMINI_API_KEYS`, `ANTHROPIC_API_KEYS`.
* **Offline models** (pick the *OFFLINE* ones in the AI assistant; they run inside the browser, no network after the one-time download):
  * *Titan Coder* (Gemma 3 1B, ~870 MB) – answers coding questions; works on any phone or PC.
  * *Titan Coder Pro* (Phi-3.5 mini 3.8B, ~2.3 GB) – the bigger, stronger coding model. **Needs a GPU browser** (Chrome/Edge with WebGPU + FP16 on a recent PC or phone, opened as `http://localhost` or https) and ~6 GB free RAM.
  * *Titan Nano* (ships inside the project) and *Titan Mini* – quick general chat.
  * Install with the **Install** button on the AI start screen or the model picker (any member), or `node tools/get-model.js coder|coderpro|mini`.
  * **Speed:** with a GPU the models run on WebGPU (many times faster, labelled `OFFLINE · GPU`); without one they use the CPU (WebAssembly) build, which is slow for the 1B+ models (roughly 1–10 tokens/s depending on the machine). If the GPU path fails the app falls back to the CPU build by itself. WebGPU is switched off by browsers on plain `http://192.168.x.x` addresses – use `http://localhost` on the host machine.
  * **Host engines (fast, shared by every device on the network):** the models do not have to run inside each visitor's browser. The computer (or phone) that hosts the site can run them with its own CPU/GPU and everyone just chats with it:
    * *Fast mode* (Windows / Linux / macOS host): AI assistant → **Fast mode → Turn on** (admin) installs a native ONNX runtime (~240 MB) so the same downloaded models run natively – about 15× faster than the in-browser CPU build in my tests (Windows tries the GPU through DirectML first and falls back to the CPU). Also unlocks *Titan Host Coder* (Phi-4 mini 3.8B).
    * *llama.cpp* (any host incl. Android/Termux): if `llama-server` is installed (Termux: `pkg install llama-cpp`, Windows: `winget install ggml.llamacpp`, macOS: `brew install llama.cpp`) the install box offers **Titan Phone Coder** (Phi-4 mini, 2.3 GB) and **Titan Max Coder** (Gemma 3 12B, 7 GB). The site starts and stops llama.cpp by itself and picks them as the default model.
  * **Fastest of all:** admins can add a free cloud API key (Groq, OpenRouter, Gemini …) under Admin → AI providers, or run Ollama / llama.cpp on the PC – the site detects them automatically and lists their models.
* Uploaded files: the Chrome extension package (`.crx` + unpacked zip, from `seed/`) is pre-loaded in **Files**.

## Security notes (honest version)
No website can truly stop someone opening browser developer tools. What this project does instead:
secrets (password hashes, API keys, session secret) live only on the server; sessions are signed HttpOnly cookies;
the workspace script is served only after login; key-presses for F12 / Ctrl+Shift+I / Ctrl+U and right-click are blocked, and opening dev-tools
makes the page wipe the workspace and sign out.

## Develop / test
```bash
TT_GATE=<phrase> TT_ADMIN_PW=<admin pw> TT_USER_PW=<member pw> npm test   # Playwright end-to-end, uses a mock AI server
```
Layout: `server.js` · `lib/` (config, db, auth, hub, providers, titans-api, portal pages) · `public/portal` (portal CSS/JS) · `private/` (workspace, login-protected) · `vendor/` (WASM runtime) · `seed/` · `tools/` · `test/`.

## Use it from other devices (phones, laptops on the same Wi-Fi / LAN)
The server listens on all network interfaces. When it starts it prints the addresses other devices can open, e.g.
`http://192.168.1.23:8000/`. Works on any Wi-Fi, hotspot or LAN; if the network changes, just start it again and use the new address.
* **Windows:** `start.bat` adds a one-time Windows Firewall rule for the port (click *Yes* on the prompt).
* **Linux:** if you use `ufw`: `sudo ufw allow 8000/tcp`.  **Android (Termux):** nothing to do.
* Everything works over plain `http://` on the LAN, including the offline AI model (it just runs single-threaded there).
