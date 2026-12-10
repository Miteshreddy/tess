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
* **Offline models** (pick the *OFFLINE* ones in the AI assistant; they run in the browser with WebAssembly, no network):
  * *Titan Coder* (Gemma 3 1B) – answers any coding question: writes, explains and debugs code. About 870 MB, downloaded with one click from the model picker (any member can do it, needs internet once). Needs ~3 GB free RAM.

  * *Titan Nano* (SmolLM2 135M) ships inside the project (`bundled/`, unpacked automatically on first start). Bigger chat model: `node tools/get-model.js mini`; coding model: `node tools/get-model.js coder`.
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
