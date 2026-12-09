# Office LLM Chat — Deployment Guide

A self-hosted chat website: login gate, user/admin accounts, group + private
chat, file drop, and an AI chatbot backed by **offline local models (Ollama)**
plus **cloud models (Groq / OpenRouter)** when internet is available.

## Accounts

| Role  | Username | Password   | How to log in |
|-------|----------|------------|---------------|
| Admin | `admin`  | `admin123` | Decoy gate → "Admin login" tab |
| User  | `user`   | `admin123` | Decoy gate → "Login" tab |
| User  | `user2`  | `admin123` | Decoy gate → "Login" tab |

**Decoy gate:** the site first shows a fake portal. Type the password **`laddu`**
there to reveal the real login screen. (All previous users were removed.)

New sign-ups land as "pending" until the admin approves them in the admin panel.

---

## Deploy on a Windows host (the normal case — recommended)

Pick **one capable PC** on the WiFi to be the host. Everyone else just opens a browser.

1. **One-time, while the host still has internet** — download offline models:
   ```powershell
   .\setup-ollama.ps1
   ```
2. **One-time** — open the port on the host's firewall (run as Administrator):
   ```powershell
   .\allow-firewall.ps1
   ```
   You do **not** touch the other 100 PCs. They only browse out, which Windows
   Defender already allows. Only the host needs this inbound rule.
3. **Every time** — start the server:
   ```powershell
   .\start.ps1
   ```
   It prints the LAN addresses, e.g. `http://10.11.3.7:8000`.
4. On any PC/phone on the same WiFi, open that address. Done.

### No-internet WiFi
Only **local (Ollama)** models answer offline — that's expected. Groq/OpenRouter
need internet and will show a clear error when offline. Make sure
`setup-ollama.ps1` was run earlier (while online) so the models are on disk.

---

## Running on iPhone (iOS)

Ollama has **no iOS build**, so the iPhone can't be the model server the usual way.
Two supported options:

**A. iPhone is just a client (easiest).** Keep the model host as a Windows/Mac PC
on the WiFi, and open its `http://10.11.x.y:8000` in Safari. Nothing to install on
the phone.

**B. iPhone runs everything offline (on-device model).**
1. Install a shell app (a-Shell / iSH) and get Node, then run:
   ```sh
   PORT=8000 node server.js
   ```
2. For the model, install an on-device **llama.cpp**-based app that can load a
   **GGUF** file from your **Downloads/Files** folder and expose an
   OpenAI-compatible server (`/v1/chat/completions`). Use a small **US** model
   GGUF, e.g. **Llama-3.2-1B-Instruct** or **Phi-3.5-mini-instruct** (Q4).
3. Tell the website where that on-device server is:
   ```sh
   LOCAL_OAI_HOST=http://127.0.0.1:8080 node server.js
   ```
   The GGUF then appears in the model list as `... (On-device / Offline)` and
   answers with no internet.

---

## Configuration (environment variables)

| Variable         | Default                   | Meaning |
|------------------|---------------------------|---------|
| `PORT`           | `8000`                    | Web server port |
| `OLLAMA_HOST`    | `http://127.0.0.1:11434`  | Where Ollama runs (can be another LAN PC) |
| `LOCAL_OAI_HOST` | `http://127.0.0.1:8080`   | On-device OpenAI-compatible server (iOS GGUF) |
| `JWT_SECRET`     | built-in                  | Change for production |

## Models
- **Offline / Local:** every model installed in Ollama is auto-listed. Chinese
  families (Qwen, DeepSeek, Yi, GLM, etc.) are filtered out — US models only.
- **Cloud (internet only):** Groq GPT-OSS + Compound (US models; Qwen/ALLaM removed).
  Three Groq keys are pre-loaded with automatic failover.

## Notes
- `db.json` is the data store; a timestamped backup was made during setup.
- The `AQ.Ab8RN6...` token you provided is not a Groq/OpenRouter key format and is
  not wired up — tell me the provider and I'll add it.
- There is a destructive `nuclear-panik` admin route in `server.js` that deletes
  the app. Consider removing it before real use.

## API keys
Keys are read from `keys.local.json` (not committed): `{"groq":["gsk_..."],"openrouter":["sk-or-..."]}`, or env vars `GROQ_API_KEYS` / `OPENROUTER_API_KEYS` (comma separated). Copy that file along when you move the project to the host PC.
