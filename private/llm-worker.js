// On-device language model worker (runs fully offline once the weights are on the server/phone).
import { pipeline, TextStreamer, InterruptableStoppingCriteria, env } from './lm/vendor/transformers.web.min.js';

const base = new URL('./lm/', self.location.href).href;
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = base + 'models/';
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = { mjs: base + 'vendor/ort-wasm-simd-threaded.mjs', wasm: base + 'vendor/ort-wasm-simd-threaded.wasm' };
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;

let gen = null, loadedRepo = '';
const stopper = new InterruptableStoppingCriteria();

async function load(repo, dtype) {
  if (gen && loadedRepo === repo) return;
  gen = null;
  const files = {};
  gen = await pipeline('text-generation', repo, {
    device: 'wasm', dtype: dtype || 'q4',
    progress_callback: p => {
      if (p.status === 'progress') { files[p.file] = p; let l = 0, t = 0; for (const k in files) { l += files[k].loaded || 0; t += files[k].total || 0; } postMessage({ type: 'load', loaded: l, total: t }); }
    }
  });
  loadedRepo = repo;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.repo, m.dtype); postMessage({ type: 'ready' }); }
    else if (m.type === 'stop') { stopper.interrupt(); }
    else if (m.type === 'gen') {
      await load(m.repo, m.dtype);
      stopper.reset();
      let n = 0;
      const streamer = new TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: t => { n++; postMessage({ type: 'tok', text: t }); } });
      await gen(m.messages, { max_new_tokens: m.max || 512, do_sample: true, temperature: 0.4, top_p: 0.9, repetition_penalty: 1.1, streamer, stopping_criteria: stopper });
      postMessage({ type: 'done', n });
    }
  } catch (err) { postMessage({ type: 'error', error: String(err && err.message || err) }); }
};
