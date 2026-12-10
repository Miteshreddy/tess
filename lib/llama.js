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
const CODER = 'You are Titan Coder, an expert programming assistant. Answer any coding question. ALWAYS put every piece of code inside a Markdown fenced code block: a line with three backticks and the language name (for example ```python), the code, then a line with three backticks. Use Python if no language is given. Write complete, correct, runnable code. After the code give at most three short bullets (idea, time/space complexity, edge cases). No long introductions. Never invent library functions.';
const TIERS = {
  fast: { key: 'fast', alias: 'titan-fast', label: 'Titan Fast (Phi-4 mini 3.8B)', repo: 'bartowski/microsoft_Phi-4-mini-instruct-GGUF', file: 'microsoft_Phi-4-mini-instruct-Q4_0.gguf', sizeMB: 2223, ctx: 4096, minRamGB: 4, system: CODER,
    note: 'Recommended for phones. Answers start in about a second and stream fast (Microsoft, 2.2 GB). Good for easy and medium LeetCode; use an API key for the hardest ones.' },
  reasoner: { key: 'reasoner', alias: 'titan-reasoner', label: 'Titan Reasoner (Phi-4 reasoning plus 14B)', repo: 'bartowski/microsoft_Phi-4-reasoning-plus-GGUF', file: 'microsoft_Phi-4-reasoning-plus-Q3_K_M.gguf', sizeMB: 7360, ctx: 8192, minRamGB: 9, system: CODER, reasoning: true,
    note: 'Smartest model that fits a 12 GB phone (Microsoft, 14B). Optional and SLOW: thinks for several minutes before answering. Close other apps; needs ~9 GB free RAM.' },
};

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
  return { found: !!bin, termux: isTermux(), running: state.ready, starting: state.starting, external: state.external, model: state.key, error: state.error,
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
  const pref = ['fast', 'reasoner'];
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
  if (!isTermux()) return Promise.reject(new Error('Install llama.cpp with your package manager (Windows: winget install ggml.llamacpp, macOS: brew install llama.cpp) and restart the site.'));
  if (findBin()) return Promise.resolve();
  if (binJob.state === 'running') return Promise.resolve();
  Object.assign(binJob, { state: 'running', error: '' });
  const p = spawn('pkg', ['install', '-y', 'llama-cpp'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-1500); });
  p.on('error', e => Object.assign(binJob, { state: 'error', error: 'Could not run pkg: ' + e.message }));
  p.on('close', c => { if (c === 0 && findBin()) binJob.state = 'done'; else if (binJob.state !== 'error') Object.assign(binJob, { state: 'error', error: 'pkg install failed. In Termux run: pkg install llama-cpp  – ' + err.trim().split('\n').pop() }); });
  return Promise.resolve();
}

// how many characters of chat history the running model can take
const ctxChars = () => { const t = TIERS[state.key]; return t ? Math.floor(t.ctx * 2.4) : 12000; };

module.exports = { TIERS, status, start, stop, autostart, download, installBinary, findBin, tierByAlias, installed, ctxChars, CODER };
