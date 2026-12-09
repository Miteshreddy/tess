'use strict';
// Offline (on-device) model manager. Weights are downloaded once (needs internet),
// stored in data/models and served to the browser, which runs them with WebAssembly –
// no network needed afterwards, works on Android Chrome.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const TIERS = {
  nano: { key: 'nano', label: 'Titan Nano (SmolLM2 135M)', repo: 'HuggingFaceTB/SmolLM2-135M-Instruct', dtype: 'q4', onnx: 'onnx/model_q4.onnx', sizeMB: 190,
    note: 'Smallest and fastest. Good for quick answers on low-RAM phones.' },
  mini: { key: 'mini', label: 'Titan Mini (SmolLM2 360M)', repo: 'HuggingFaceTB/SmolLM2-360M-Instruct', dtype: 'q4', onnx: 'onnx/model_q4.onnx', sizeMB: 395,
    note: 'Better answers, needs ~1.5 GB free RAM. Recommended.' }
};
const SMALL_FILES = ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'vocab.json', 'merges.txt'];

const jobs = {}; // key -> {state:'idle'|'running'|'done'|'error', done, total, file, error}

function dirFor(t) { return path.join(cfg.MODEL_DIR, ...t.repo.split('/')); }
function installed(t) {
  const d = dirFor(t);
  return fs.existsSync(path.join(d, t.onnx)) && fs.existsSync(path.join(d, 'config.json')) && fs.existsSync(path.join(d, 'tokenizer.json'))
    && !fs.existsSync(path.join(d, t.onnx + '.part'));
}
function status() {
  return Object.values(TIERS).map(t => ({ key: t.key, label: t.label, repo: t.repo, dtype: t.dtype, sizeMB: t.sizeMB, note: t.note,
    installed: installed(t), job: jobs[t.key] || { state: 'idle' } }));
}

async function download(key, onProgress) {
  const t = TIERS[key];
  if (!t) throw new Error('Unknown model');
  if (jobs[key] && jobs[key].state === 'running') return jobs[key];
  const job = jobs[key] = { state: 'running', done: 0, total: 0, file: '', error: '' };
  (async () => {
    try {
      const dir = dirFor(t);
      const files = [...SMALL_FILES, t.onnx];
      // sizes first
      for (const f of files) {
        const url = `https://huggingface.co/${t.repo}/resolve/main/${f}`;
        const dest = path.join(dir, f);
        if (fs.existsSync(dest) && !dest.endsWith('.part')) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        job.file = f;
        const r = await fetch(url, { redirect: 'follow' });
        if (r.status === 404 && SMALL_FILES.includes(f)) continue; // optional file
        if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
        const len = Number(r.headers.get('content-length')) || 0;
        const part = dest + '.part';
        const out = fs.createWriteStream(part);
        let got = 0;
        const base = job.done;
        job.total = base + len || job.total;
        for await (const chunk of r.body) {
          if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
          got += chunk.length; job.done = base + got;
          if (onProgress) onProgress(job);
        }
        await new Promise((res, rej) => out.end(e => e ? rej(e) : res()));
        fs.renameSync(part, dest);
      }
      job.state = 'done';
    } catch (e) {
      job.state = 'error'; job.error = e.message;
    }
    if (onProgress) onProgress(job);
  })();
  return job;
}

module.exports = { TIERS, status, download, installed, dirFor };
