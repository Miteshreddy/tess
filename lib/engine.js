'use strict';
// Host engine: runs the on-device models (same files the browser uses) on THIS computer's own CPU/GPU with a
// native ONNX runtime, so every phone / laptop on the network gets fast answers without using its own hardware.
// The runtime (~200 MB) is installed on demand into data/engine – it is not part of the ZIP because the binaries differ per OS.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { createRequire } = require('module');
const { pathToFileURL } = require('url');
const cfg = require('./config');
const offline = require('./offline');

const DIR = path.join(cfg.DATA_DIR, 'engine');
const PKG = '@huggingface/transformers@4.3.2';
const MAX_CTX = 3200;      // prompt tokens kept (oldest turns are dropped first)
const IDLE_MS = 20 * 60 * 1000;

const job = { state: 'idle', note: '', error: '' };
let T = null;                                  // transformers.js module (lazy)
const cur = { key: '', tok: null, model: null, device: '' };
let chain = Promise.resolve(), waiting = 0, active = 0, idleTimer = null;

const pkgDir = () => path.join(DIR, 'node_modules', '@huggingface', 'transformers');
const supported = () => ['win32', 'linux', 'darwin'].includes(process.platform) && ['x64', 'arm64'].includes(process.arch);
const installed = () => fs.existsSync(path.join(pkgDir(), 'dist', 'transformers.node.mjs')) && fs.existsSync(path.join(DIR, 'node_modules', 'onnxruntime-node'));

function status() {
  return { supported: supported(), installed: installed(), job: { ...job }, device: cur.device, loaded: cur.key, queue: waiting, platform: process.platform + '/' + process.arch };
}

function prune() { // keep only this OS/arch's native binaries (saves ~400 MB)
  try {
    const bin = path.join(DIR, 'node_modules', 'onnxruntime-node', 'bin', 'napi-v6');
    for (const os_ of fs.readdirSync(bin)) {
      const d = path.join(bin, os_);
      if (os_ !== process.platform) { fs.rmSync(d, { recursive: true, force: true }); continue; }
      for (const a of fs.readdirSync(d)) if (a !== process.arch) fs.rmSync(path.join(d, a), { recursive: true, force: true });
    }
    const mine = path.join(bin, process.platform, process.arch);
    if (fs.existsSync(mine)) for (const f of fs.readdirSync(mine)) if (/cuda|tensorrt/i.test(f)) fs.rmSync(path.join(mine, f), { force: true });
  } catch (e) { /* pruning is only an optimisation */ }
}

function install() {
  if (!supported()) return Promise.reject(new Error('The host engine is not available on this system (' + process.platform + '/' + process.arch + ').'));
  if (installed()) return Promise.resolve(job);
  if (job.state === 'running') return Promise.resolve(job);
  Object.assign(job, { state: 'running', note: 'Installing the engine (needs internet, about a minute)…', error: '' });
  fs.mkdirSync(DIR, { recursive: true });
  const pj = path.join(DIR, 'package.json');
  if (!fs.existsSync(pj)) fs.writeFileSync(pj, JSON.stringify({ name: 'tt-engine', private: true, version: '1.0.0' }));
  const win = process.platform === 'win32';
  const p = spawn(win ? 'npm.cmd' : 'npm', ['install', PKG, '--no-audit', '--no-fund', '--loglevel=error'],
    { cwd: DIR, shell: win, env: { ...process.env, ONNXRUNTIME_NODE_INSTALL_CUDA: 'skip' } });
  let err = '';
  p.stderr.on('data', d => { err += d; if (err.length > 4000) err = err.slice(-4000); });
  p.on('error', e => { Object.assign(job, { state: 'error', error: 'Could not run npm: ' + e.message }); });
  p.on('close', code => {
    if (code === 0 && installed()) { prune(); Object.assign(job, { state: 'done', note: 'Engine installed.', error: '' }); }
    else if (job.state !== 'error') Object.assign(job, { state: 'error', error: /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network/i.test(err) ? 'Could not reach the npm registry – check the internet connection and try again.' : ('Install failed: ' + (err.trim().split('\n').pop() || 'code ' + code)) });
  });
  return Promise.resolve(job);
}

async function lib() {
  if (T) return T;
  if (!installed()) throw new Error('The host engine is not installed yet.');
  const m = await import(pathToFileURL(path.join(pkgDir(), 'dist', 'transformers.node.mjs')).href);
  m.env.allowRemoteModels = false; m.env.allowLocalModels = true;
  m.env.localModelPath = cfg.MODEL_DIR + path.sep; m.env.useFSCache = false;
  T = m; return T;
}

async function unload() {
  const m = cur.model; cur.model = null; cur.tok = null; cur.key = ''; cur.device = '';
  try { if (m && m.dispose) await m.dispose(); } catch (e) {}
}

async function ensure(key) {
  if (cur.key === key && cur.model) return;
  const t = offline.TIERS[key];
  if (!t || !t.dtypes.q4) throw new Error('That model cannot run on the host engine.');
  if (!offline.installed(t, 'q4')) throw new Error('The model files are not installed on the host yet.');
  const m = await lib();
  await unload();
  const devices = process.platform === 'win32' ? ['dml', 'cpu'] : ['cpu']; // DirectML = any Windows GPU; falls back to CPU
  let last;
  for (const d of devices) {
    try {
      const tok = await m.AutoTokenizer.from_pretrained(t.repo);
      const model = await m.AutoModelForCausalLM.from_pretrained(t.repo, { dtype: 'q4', device: d });
      Object.assign(cur, { key, tok, model, device: d }); return;
    } catch (e) { last = e; }
  }
  throw new Error('Could not load the model on the host: ' + (last && last.message || last));
}

function touch() { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (!active && !waiting) unload(); }, IDLE_MS); if (idleTimer.unref) idleTimer.unref(); }

// messages: [{role:'system'|'user'|'assistant', content}] – generation is serialised so many devices can share one engine
function stream(key, messages, { signal, onDelta, onQueue, max, temp, rep }) {
  const t = offline.TIERS[key];
  waiting++; if (onQueue) onQueue(waiting);
  const run = async () => {
    waiting--; active++;
    try {
      if (signal && signal.aborted) return;
      await ensure(key);
      const m = T, tok = cur.tok;
      let msgs = messages.map(x => ({ role: x.role, content: String(x.content || '') }));
      let inputs = tok.apply_chat_template(msgs, { add_generation_prompt: true, return_dict: true });
      while (inputs.input_ids.dims[1] > MAX_CTX && msgs.length > 2) { // too long: drop the oldest turn after the system prompt
        msgs.splice(msgs[0].role === 'system' ? 1 : 0, 1);
        inputs = tok.apply_chat_template(msgs, { add_generation_prompt: true, return_dict: true });
      }
      const stopper = new m.InterruptableStoppingCriteria();
      const onAbort = () => stopper.interrupt();
      if (signal) signal.addEventListener('abort', onAbort);
      const streamer = new m.TextStreamer(tok, { skip_prompt: true, skip_special_tokens: true, callback_function: s => { if (s) onDelta(s); } });
      try {
        await cur.model.generate({ ...inputs, max_new_tokens: max || t.max || 700, do_sample: true, temperature: temp || t.temp || 0.4, top_p: 0.9,
          repetition_penalty: rep || t.rep || 1.05, streamer, stopping_criteria: stopper });
      } finally { if (signal) signal.removeEventListener('abort', onAbort); }
    } finally { active--; touch(); }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

// models the host engine can serve right now
function models() {
  if (!installed()) return [];
  return Object.values(offline.TIERS).filter(t => t.dtypes.q4 && offline.installed(t, 'q4'))
    .map(t => ({ key: t.key, label: t.label, note: t.note, kind: t.kind || 'chat', hostOnly: !!t.hostOnly }));
}

module.exports = { status, install, stream, models, installed, supported, DIR };
