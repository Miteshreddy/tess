'use strict';
// llama.cpp manager – runs a real native LLM on THIS device's CPU (phone, laptop or PC) and shares it with every
// device that opens the site. Works with any `llama-server` binary: on Android/Termux `pkg install llama-cpp`,
// on Windows `winget install ggml.llamacpp`, on macOS `brew install llama.cpp`, or put llama-server in data/engine/.
// Models are plain GGUF files downloaded to data/gguf.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const cfg = require('./config');

const DIR = path.join(cfg.DATA_DIR, 'gguf');
// Prompt that turns the small phone model into a careful LeetCode solver (English only). A short worked example
// shows it the exact answer shape every time (few-shot prompting – the model on the phone cannot be retrained).
const CODER = 'You are Titan Coder, an expert competitive programmer. ALWAYS reply in English only, even if the question uses another language. ' +
  'For every coding or LeetCode problem answer in exactly this order:\n' +
  '1. **Idea** – 2 to 4 short lines naming the right technique (hash map, two pointers, sliding window, binary search, BFS/DFS, heap, DP, greedy, union-find, monotonic stack, etc.).\n' +
  '2. **Code** – ONE complete, correct, efficient solution in a single fenced code block. Use Python unless another language is asked. ' +
  'Use the real LeetCode signature: class Solution with the exact method name (Java/C++ too). No input() or print() unless asked.\n' +
  '3. **Complexity** – time and space in Big-O.\n' +
  'Before writing the final code, silently trace the sample input through your logic and check edge cases (empty input, one element, duplicates, negatives, overflow). ' +
  'Use while loops where a window must shrink several steps. Never use brute force when a faster standard method exists. Never invent library functions. No filler.\n\n' +
  'Example of a perfect answer:\nUser: LeetCode 1 Two Sum\nAssistant:\n**Idea** – Store each number\'s index in a hash map; for each x, check if target - x was seen.\n' +
  '```python\nclass Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        seen = {}\n        for i, x in enumerate(nums):\n            if target - x in seen:\n                return [seen[target - x], i]\n            seen[x] = i\n        return []\n```\n' +
  '**Complexity** – Time O(n), space O(n).';
// Only strong, English-first models from US companies (Microsoft, Google) that fit a 12 GB phone. All use the LeetCode prompt above.
const TIERS = {
  smart: { key: 'smart', alias: 'titan-smart', label: 'Titan Smart (Google Gemma 3 12B)', repo: 'bartowski/google_gemma-3-12b-it-GGUF', file: 'google_gemma-3-12b-it-Q4_0.gguf', sizeMB: 6589, gpuLayers: 22, ctx: 6144, minRamGB: 8, system: CODER,
    note: 'Best balance of brains and speed on a phone (6.6 GB). Much stronger at LeetCode than the small ones; about 5-8 words per second.' },
  coder: { key: 'coder', alias: 'titan-coder', label: 'Titan Coder (Microsoft Phi-4 14B)', repo: 'bartowski/phi-4-GGUF', file: 'phi-4-Q3_K_M.gguf', sizeMB: 7022, gpuLayers: 18, ctx: 6144, minRamGB: 9, system: CODER,
    note: 'Strongest coder that fits (7 GB). Slowest of the four; close other apps first.' },
  fast: { key: 'fast', alias: 'titan-fast', label: 'Titan Fast (Microsoft Phi-4 mini 3.8B)', repo: 'bartowski/microsoft_Phi-4-mini-instruct-GGUF', file: 'microsoft_Phi-4-mini-instruct-Q4_0.gguf', sizeMB: 2223, ctx: 6144, minRamGB: 4, system: CODER,
    note: 'Very fast (2.2 GB), answers start in a second. Good for easy and medium problems.' },
  gemma4: { key: 'gemma4', alias: 'titan-swift', label: 'Titan Swift (Google Gemma 3 4B)', repo: 'bartowski/google_gemma-3-4b-it-GGUF', file: 'google_gemma-3-4b-it-Q4_0.gguf', sizeMB: 2260, ctx: 6144, minRamGB: 4, system: CODER,
    note: 'Very fast (2.3 GB). A second small model to try when Titan Fast gets one wrong.' },
};
// models this app used before: delete them once so they stop wasting storage
const OLD_FILES = ['microsoft_Phi-4-reasoning-plus-Q3_K_M.gguf'];
try { for (const f of OLD_FILES) for (const x of [f, f + '.part']) fs.rmSync(path.join(DIR, x), { force: true }); } catch (e) {}

const state = { child: null, key: '', ready: false, starting: false, external: false, error: '', log: '' };
const jobs = {};            // model key -> {state, done, total, error}
const binJob = { state: 'idle', error: '' };

const isTermux = () => /com\.termux/.test(process.env.PREFIX || '') || process.platform === 'android';
const exe = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
function port() { try { return Number(new URL(cfg.LOCAL_OAI_HOST).port) || 8080; } catch (e) { return 8080; } }

function findBin() {
  const c = [];
  if (process.env.LLAMA_SERVER) c.push(process.env.LLAMA_SERVER);
  c.push(path.join(cfg.DATA_DIR, 'engine', exe));
  for (const d of (process.env.PATH || '').split(path.delimiter)) if (d) c.push(path.join(d, exe));
  if (process.env.PREFIX) c.push(path.join(process.env.PREFIX, 'bin', exe));
  return c.find(f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }) || '';
}
const fileOf = t => path.join(DIR, t.file);
const installed = t => fs.existsSync(fileOf(t)) && !fs.existsSync(fileOf(t) + '.part');
const tierByAlias = a => Object.values(TIERS).find(t => t.alias === a);

function status() {
  const bin = findBin();
  return { found: !!bin, termux: isTermux(), win: process.platform === 'win32', running: state.ready, starting: state.starting, external: state.external, model: state.key, error: state.error,
    binJob: { ...binJob }, cpus: os.cpus().length, ramGB: Math.round(os.totalmem() / 1073741824),
    tiers: Object.values(TIERS).map(t => ({ key: t.key, alias: t.alias, label: t.label, note: t.note, sizeMB: t.sizeMB, minRamGB: t.minRamGB, installed: installed(t), job: jobs[t.key] || { state: 'idle' } })) };
}

async function health() {
  try {
    const r = await fetch(cfg.LOCAL_OAI_HOST + '/health', { signal: AbortSignal.timeout(1500) });
    if (r.status !== 404) return r.status;
    return (await fetch(cfg.LOCAL_OAI_HOST + '/v1/models', { signal: AbortSignal.timeout(1500) })).status; // servers without /health
  } catch (e) { return 0; }
}

function stop() { const c = state.child; state.child = null; state.ready = false; state.key = ''; if (c) { try { c.kill(); } catch (e) {} } }
process.on('exit', () => { try { if (state.child) state.child.kill(); } catch (e) {} });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { try { if (state.child) state.child.kill(); } catch (e) {} process.exit(0); });

async function start(key, onReady) {
  const t = TIERS[key];
  if (!t || !installed(t)) throw new Error('That model is not downloaded yet.');
  const bin = findBin(); if (!bin) throw new Error('llama.cpp (llama-server) is not installed on this device yet.');
  if (state.ready && state.key === key) return;
  stop();
  if (await health()) { state.external = true; state.ready = true; return; } // someone already runs a server on that port – just use it
  state.external = false; state.error = ''; state.starting = true; state.log = '';
  const cores = os.cpus().length, threads = cores >= 8 ? 4 : Math.max(2, cores - 1); // big cores only: using the little cores makes phones slower
  const args = ['-m', fileOf(t), '-a', t.alias, '-c', String(t.ctx), '-t', String(threads), '--host', '127.0.0.1', '--port', String(port()), '-b', '256', '-ub', '256'];
  // laptops/PCs with a graphics card: put the model's layers on the GPU (a CPU-only build ignores this).
  // Sized for a 4 GB card like the GTX 1650; set LLAMA_NGL to override (0 = CPU only, 99 = all).
  if (!isTermux()) args.push('-ngl', String(process.env.LLAMA_NGL || t.gpuLayers || 99));
  if (t.reasoning) args.push('--jinja'); // use the model's own chat template, which starts the step-by-step <think> section
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  state.child = child; state.key = key;
  const grab = d => { state.log = (state.log + d).slice(-3000); };
  child.stdout.on('data', grab); child.stderr.on('data', grab);
  child.on('error', e => { state.error = 'Could not start llama-server: ' + e.message; state.starting = false; state.child = null; });
  child.on('exit', code => { if (state.child === child) { state.child = null; state.ready = false; state.starting = false; if (!state.error) state.error = 'llama-server stopped (code ' + code + '). ' + state.log.trim().split('\n').slice(-2).join(' ').slice(0, 200); } });
  const t0 = Date.now();
  while (state.child === child && Date.now() - t0 < 10 * 60 * 1000) {
    if (await health() === 200) { state.ready = true; state.starting = false; if (onReady) await onReady(); return; }
    await new Promise(r => setTimeout(r, 1500));
  }
  state.starting = false;
  if (!state.ready) throw new Error(state.error || 'llama-server did not become ready.');
}

function bestInstalled() {
  const pref = ['smart', 'coder', 'fast', 'gemma4'];
  return pref.find(k => installed(TIERS[k]));
}
// called at boot and after a download: start the best downloaded model if llama-server exists
async function autostart(onReady) {
  try { const k = bestInstalled(); if (k && findBin() && !state.ready && !state.starting) await start(k, onReady); } catch (e) { state.error = e.message; }
}

async function download(key, onReady) {
  const t = TIERS[key]; if (!t) throw new Error('Unknown model');
  if (jobs[key] && jobs[key].state === 'running') return;
  const job = jobs[key] = { state: 'running', done: 0, total: 0, error: '' };
  (async () => {
    try {
      fs.mkdirSync(DIR, { recursive: true });
      try { const st = fs.statfsSync(DIR); const free = st.bavail * st.bsize; if (free < t.sizeMB * 1.05 * 1048576) throw new Error(`Not enough free storage: need about ${Math.ceil(t.sizeMB * 1.05)} MB, only ${Math.floor(free / 1048576)} MB free.`); }
      catch (e) { if (/Not enough/.test(e.message)) throw e; }
      const dest = fileOf(t), part = dest + '.part';
      let have = fs.existsSync(part) ? fs.statSync(part).size : 0; // resume an interrupted download
      const r = await fetch(`https://huggingface.co/${t.repo}/resolve/main/${t.file}`, { redirect: 'follow', headers: have ? { Range: 'bytes=' + have + '-' } : {} });
      if (r.status === 416) { have = 0; fs.rmSync(part, { force: true }); throw new Error('Download state was stale – press Install again.'); }
      if (!r.ok && r.status !== 206) throw new Error('Download failed: HTTP ' + r.status);
      if (r.status === 200 && have) have = 0; // server ignored the range
      const len = Number(r.headers.get('content-length')) || 0;
      job.total = have + len; job.done = have;
      const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
      for await (const chunk of r.body) { if (!out.write(chunk)) await new Promise(res => out.once('drain', res)); job.done += chunk.length; }
      await new Promise((res, rej) => out.end(e => e ? rej(e) : res()));
      fs.renameSync(part, dest);
      job.state = 'done';
      if (findBin()) autostart(onReady);
    } catch (e) {
      job.state = 'error';
      job.error = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|terminated/i.test(e.message + (e.cause ? ' ' + e.cause.code : '')) ? 'Connection lost – press Install again to resume where it stopped.' : e.message;
    }
  })();
}

// Termux only: install llama.cpp with the package manager
function installBinary() {
  if (process.platform === 'win32') return installWindows();
  if (!isTermux()) return Promise.reject(new Error('Install llama.cpp with your package manager (macOS: brew install llama.cpp, Linux: see llama.cpp releases) and restart the site.'));
  if (findBin()) return Promise.resolve();
  if (binJob.state === 'running') return Promise.resolve();
  Object.assign(binJob, { state: 'running', error: '' });
  const p = spawn('pkg', ['install', '-y', 'llama-cpp'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-1500); });
  p.on('error', e => Object.assign(binJob, { state: 'error', error: 'Could not run pkg: ' + e.message }));
  p.on('close', c => { if (c === 0 && findBin()) binJob.state = 'done'; else if (binJob.state !== 'error') Object.assign(binJob, { state: 'error', error: 'pkg install failed. In Termux run: pkg install llama-cpp  – ' + err.trim().split('\n').pop() }); });
  return Promise.resolve();
}

// Windows: fetch the official llama.cpp build (CUDA for NVIDIA cards) into data\\engine
function installWindows() {
  if (findBin()) return Promise.resolve();
  if (binJob.state === 'running') return Promise.resolve();
  Object.assign(binJob, { state: 'running', error: '' });
  const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'windows', 'get-llama.ps1')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-1500); });
  p.on('error', e => Object.assign(binJob, { state: 'error', error: 'Could not run PowerShell: ' + e.message }));
  p.on('close', c => { if (c === 0 && findBin()) binJob.state = 'done'; else if (binJob.state !== 'error') Object.assign(binJob, { state: 'error', error: 'llama.cpp download failed: ' + err.trim().split('\n').pop() }); });
  return Promise.resolve();
}

// how many characters of chat history the running model can take
const ctxChars = () => { const t = TIERS[state.key]; return t ? Math.floor(t.ctx * 2.4) : 12000; };

module.exports = { TIERS, status, start, stop, autostart, download, installBinary, findBin, tierByAlias, installed, ctxChars, CODER };
