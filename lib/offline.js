'use strict';
// Offline (on-device) model manager. Weights are downloaded once (needs internet),
// stored in data/models and served to the browser, which runs them with WebAssembly –
// no network needed afterwards, works on Android Chrome.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const CODER_SYSTEM = 'You are Titan Coder, an expert programming assistant. Answer any coding question. ALWAYS put every piece of code inside a Markdown fenced code block: a line with three backticks and the language name (for example ```python), the code, then a line with three backticks. Use Python if no language is given. Write complete, correct, runnable code. After the code give at most three short bullets (idea, time/space complexity, edge cases). No long introductions. Never invent library functions.';
const TIERS = {
  nano: { key: 'nano', label: 'Titan Nano (SmolLM2 135M)', repo: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    dtypes: { q4: { onnx: 'onnx/model_q4.onnx', sizeMB: 190 } },
    note: 'Built in, works instantly in the browser with no download. For coding use Titan Phone Coder.' },
};
const SMALL_FILES = ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'vocab.json', 'merges.txt'];

const jobs = {}; // key:dtype -> {state:'idle'|'running'|'done'|'error', done, total, file, error}

function dirFor(t) { return path.join(cfg.MODEL_DIR, ...t.repo.split('/')); }
function installed(t, dtype) {
  const v = t.dtypes[dtype]; if (!v) return false;
  const d = dirFor(t);
  return [v.onnx, ...(v.extra || [])].every(f => fs.existsSync(path.join(d, f)) && !fs.existsSync(path.join(d, f + '.part')))
    && fs.existsSync(path.join(d, 'config.json')) && fs.existsSync(path.join(d, 'tokenizer.json'));
}
function defaultDtype(t) { return t.dtypes.q4 ? 'q4' : Object.keys(t.dtypes)[0]; }
function status() {
  return Object.values(TIERS).map(t => {
    const dt = {}; for (const k of Object.keys(t.dtypes)) dt[k] = { installed: installed(t, k), sizeMB: t.dtypes[k].sizeMB, job: jobs[t.key + ':' + k] || { state: 'idle' } };
    const run = Object.values(dt).find(x => x.job.state === 'running') || Object.values(dt).find(x => x.job.state === 'error') || Object.values(dt)[0];
    return { key: t.key, label: t.label, repo: t.repo, note: t.note, kind: t.kind || 'chat', gpuOnly: !!t.gpuOnly, hostOnly: !!t.hostOnly,
      system: t.system || '', max: t.max || 0, temp: t.temp || 0, rep: t.rep || 0,
      dtype: defaultDtype(t), dtypes: dt, sizeMB: dt[defaultDtype(t)].sizeMB,
      installed: Object.values(dt).some(x => x.installed), job: run.job };
  });
}

async function download(key, onProgress, dtype) {
  const t = TIERS[key];
  if (!t) throw new Error('Unknown model');
  dtype = dtype && t.dtypes[dtype] ? dtype : defaultDtype(t);
  const jk = key + ':' + dtype, V = t.dtypes[dtype];
  if (jobs[jk] && jobs[jk].state === 'running') return jobs[jk];
  const job = jobs[jk] = { state: 'running', done: 0, total: 0, file: '', error: '' };
  (async () => {
    try {
      const dir = dirFor(t);
      fs.mkdirSync(dir, { recursive: true });
      try { const st = fs.statfsSync(dir); const free = st.bavail * st.bsize; if (free < V.sizeMB * 1.15 * 1048576) throw new Error(`Not enough free storage: need about ${Math.ceil(V.sizeMB * 1.15)} MB, only ${Math.floor(free / 1048576)} MB free.`); }
      catch (e) { if (/Not enough/.test(e.message)) throw e; }
      const files = [...SMALL_FILES, V.onnx, ...(V.extra || [])];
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
      job.state = 'error'; job.error = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|terminated/i.test(e.message + (e.cause ? ' ' + e.cause.code : '')) ? 'Could not reach huggingface.co - check your internet connection and try again.' : e.message;
    }
    if (onProgress) onProgress(job);
  })();
  return job;
}

module.exports = { TIERS, status, download, installed, dirFor, defaultDtype };
