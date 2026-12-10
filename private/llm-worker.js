// On-device language model worker (runs fully offline once the weights are on the server/phone).
import { AutoModelForCausalLM, PreTrainedTokenizer, TextStreamer, InterruptableStoppingCriteria, env } from './lm/vendor/transformers.min.js';

const base = new URL('./lm/', self.location.href).href;
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = base + 'models/';
env.useBrowserCache = !!self.caches; // the Cache API only exists on https or localhost – plain http://192.168.x.x pages must skip it
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) : 1;
let runtimeDevice = '';
function setRuntime(device) { // the WebGPU build of the ONNX runtime is a different set of files than the CPU (WebAssembly) one
  if (runtimeDevice && runtimeDevice !== device) throw Object.assign(new Error('restart'), { restart: true });
  runtimeDevice = device;
  env.backends.onnx.wasm.wasmPaths = device === 'webgpu'
    ? { mjs: base + 'vendor/ort-wasm-simd-threaded.asyncify.mjs', wasm: base + 'vendor/ort-wasm-simd-threaded.asyncify.wasm' }
    : { mjs: base + 'vendor/ort-wasm-simd-threaded.mjs', wasm: base + 'vendor/ort-wasm-simd-threaded.wasm' };
}

let model = null, tokenizer = null, loadedRepo = '', loading = null;
const stopper = new InterruptableStoppingCriteria();

async function getJSON(url) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('Could not load ' + url.split('/').pop() + ' (' + r.status + ')');
  return r.json();
}
async function load(repo, dtype, device) {
  device = device === 'webgpu' ? 'webgpu' : 'wasm';
  if (model && loadedRepo === repo + '|' + dtype + '|' + device) return;
  setRuntime(device);
  if (loading) return loading;
  loading = (async () => {
    model = null; tokenizer = null;
    const dir = base + 'models/' + repo + '/';
    const [tj, tc] = await Promise.all([getJSON(dir + 'tokenizer.json'), getJSON(dir + 'tokenizer_config.json')]);
    tokenizer = new PreTrainedTokenizer(tj, tc);
    const files = {};
    model = await AutoModelForCausalLM.from_pretrained(repo, {
      device, dtype: dtype || 'q4',
      progress_callback: p => {
        if (p.status === 'progress') { files[p.file] = p; let l = 0, t = 0; for (const k in files) { l += files[k].loaded || 0; t += files[k].total || 0; } postMessage({ type: 'load', loaded: l, total: t }); }
      }
    });
    loadedRepo = repo + '|' + (dtype || 'q4') + '|' + device;
  })();
  try { await loading; } finally { loading = null; }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.repo, m.dtype, m.device); postMessage({ type: 'ready' }); }
    else if (m.type === 'stop') { stopper.interrupt(); }
    else if (m.type === 'gen') {
      await load(m.repo, m.dtype, m.device);
      stopper.reset();
      let n = 0;
      const streamer = new TextStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: t => { n++; postMessage({ type: 'tok', text: t }); } });
      const inputs = tokenizer.apply_chat_template(m.messages, { add_generation_prompt: true, return_dict: true });
      await model.generate({ ...inputs, max_new_tokens: m.max || 512, do_sample: true, temperature: m.temp || 0.4, top_p: 0.9, repetition_penalty: m.rep || 1.1, streamer, stopping_criteria: stopper });
      postMessage({ type: 'done', n });
    }
  } catch (err) { postMessage({ type: 'error', error: String(err && err.message || err), stack: String(err && err.stack || '').slice(0, 800), gpu: runtimeDevice === 'webgpu', restart: !!(err && err.restart) }); }
};
