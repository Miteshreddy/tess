'use strict';
// LLM provider layer: model discovery + streaming chat for OpenAI-compatible APIs,
// Anthropic, Ollama and llama.cpp-style local servers. Keys never leave the server.
const db = require('./db');
const cfg = require('./config');

const PRESETS = {
  openai:     { name: 'OpenAI',          type: 'openai',    baseUrl: 'https://api.openai.com/v1' },
  groq:       { name: 'Groq',            type: 'openai',    baseUrl: 'https://api.groq.com/openai/v1' },
  openrouter: { name: 'OpenRouter',      type: 'openai',    baseUrl: 'https://openrouter.ai/api/v1' },
  gemini:     { name: 'Google Gemini',   type: 'openai',    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  anthropic:  { name: 'Anthropic',       type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' },
  mistral:    { name: 'Mistral',         type: 'openai',    baseUrl: 'https://api.mistral.ai/v1' },
  together:   { name: 'Together AI',     type: 'openai',    baseUrl: 'https://api.together.xyz/v1' },
  cerebras:   { name: 'Cerebras',        type: 'openai',    baseUrl: 'https://api.cerebras.ai/v1' },
  xai:        { name: 'xAI',             type: 'openai',    baseUrl: 'https://api.x.ai/v1' },
  nvidia:     { name: 'NVIDIA NIM',      type: 'openai',    baseUrl: 'https://integrate.api.nvidia.com/v1' },
  ollama:     { name: 'Ollama (local)',  type: 'ollama',    baseUrl: cfg.OLLAMA_HOST },
  llamacpp:   { name: 'llama.cpp (local)', type: 'openai',  baseUrl: cfg.LOCAL_OAI_HOST + '/v1' },
  custom:     { name: 'Custom (OpenAI-compatible)', type: 'openai', baseUrl: '' }
};

const NON_CHAT = /(embed|whisper|tts|dall-e|moderation|rerank|transcrib|audio|image-gen|stable-diffusion|sdxl|flux|guard|lyria|veo|imagen|text-to-speech|speech)/i;

// Work out the provider from the API key alone (prefix first, then by trying each service).
const KEY_PREFIXES = [[/^gsk_/, 'groq'], [/^sk-ant-/, 'anthropic'], [/^sk-or-/, 'openrouter'], [/^AIza/, 'gemini'], [/^xai-/, 'xai'],
  [/^nvapi-/, 'nvidia'], [/^csk-/, 'cerebras'], [/^sk-(proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}$/, 'openai']];
async function detectKey(key) {
  key = String(key || '').trim();
  const hit = KEY_PREFIXES.find(([re]) => re.test(key));
  const tryOne = async id => {
    const pr = PRESETS[id]; const prov = { type: pr.type, baseUrl: pr.baseUrl, key };
    const models = await testProvider(prov);
    if (!models.length) throw new Error('no models');
    // some services list models without checking the key: make one tiny request to be sure the key works
    const cands = models.filter(x => !NON_CHAT.test(x.id)).slice(0, 4);
    for (const c of cands) {
      const body = { model: c.id, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] };
      const r = await fetch(cleanBase(pr.baseUrl) + (pr.type === 'anthropic' ? '/messages' : '/chat/completions'), { method: 'POST', headers: authHeaders(prov), body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (!r) continue;
      if (r.status === 401 || r.status === 403) throw new Error('key rejected');
      if (r.ok || r.status === 429) return { id, models };   // the key works
    }
    throw new Error('key not confirmed');
  };
  if (hit && hit[1] === 'openrouter') { // its model list is public, so check the key itself
    const r = await fetch(PRESETS.openrouter.baseUrl + '/key', { headers: { Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error('OpenRouter did not accept this key.');
  }
  if (hit) { try { return await tryOne(hit[1]); } catch (e) { if (hit[1] !== 'openai') throw e; } }
  const order = ['openai', 'mistral', 'together', 'groq', 'cerebras', 'xai', 'nvidia', 'gemini', 'anthropic'].filter(x => !hit || x !== hit[1]);
  const results = await Promise.allSettled(order.map(tryOne));
  const ok = results.find(r => r.status === 'fulfilled' && r.value.models.length);
  if (ok) return ok.value;
  throw new Error('This key was not accepted by any known AI provider. Check that you copied the whole key.');
}

function cleanBase(u) { return String(u || '').trim().replace(/\/+$/, ''); }

function isLoopback(u) { return /^https?:\/\/(localhost|127\.|\[::1\])/i.test(u); }

function authHeaders(p) {
  const h = { 'Content-Type': 'application/json' };
  if (p.type === 'anthropic') {
    h['x-api-key'] = p.key || '';
    h['anthropic-version'] = '2023-06-01';
  } else if (p.key) {
    h['Authorization'] = 'Bearer ' + p.key;
  }
  if (p.baseUrl.includes('openrouter.ai')) { h['X-Title'] = 'Titans'; }
  return h;
}

async function fetchJson(url, opts, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 15000);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      const msg = (j && (j.error?.message || j.error || j.message)) || txt.slice(0, 200) || r.statusText;
      const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      err.status = r.status;
      throw err;
    }
    return j;
  } finally { clearTimeout(t); }
}

// ── model discovery ────────────────────────────────────────────────────────
async function discoverModels(p) {
  const base = cleanBase(p.baseUrl);
  let list = [];
  if (p.type === 'ollama') {
    const j = await fetchJson(base + '/api/tags', { headers: authHeaders(p) }, 6000);
    list = (j.models || []).map(m => ({ id: m.name || m.model, name: m.name || m.model, size: m.size }));
  } else if (p.type === 'anthropic') {
    const j = await fetchJson(base + '/models?limit=100', { headers: authHeaders(p) });
    list = (j.data || []).map(m => ({ id: m.id, name: m.display_name || m.id }));
  } else {
    const j = await fetchJson(base + '/models', { headers: authHeaders(p) }, isLoopback(base) ? 5000 : 15000);
    const arr = Array.isArray(j) ? j : (j.data || j.models || []);
    list = arr.map(m => {
      let id = m.id || m.name || m.model;
      if (typeof id === 'string' && id.startsWith('models/')) id = id.slice(7); // Gemini
      const pr = m.pricing;
      const free = pr && Number(pr.prompt) === 0 && Number(pr.completion) === 0;
      return { id, name: m.name && m.name !== m.id && !String(m.name).startsWith('models/') ? m.name : id, free: !!free,
        ctx: m.context_length || m.context_window || undefined,
        vision: !!(m.architecture && Array.isArray(m.architecture.input_modalities) && m.architecture.input_modalities.includes('image')) || undefined };
    });
  }
  list = list.filter(m => m.id && !NON_CHAT.test(m.id));
  const seen = new Set();
  list = list.filter(m => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return list;
}

async function refreshProvider(p) {
  try {
    p.models = await discoverModels(p);
    p.lastError = '';
  } catch (e) {
    p.lastError = (e.name === 'AbortError' ? 'Timed out' : e.message || 'Failed').slice(0, 200);
  }
  p.lastRefresh = Date.now();
  db.save();
  return p;
}

let refreshing = null;
async function refreshAll(force) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const now = Date.now();
    await Promise.all(db.data.providers.filter(p => p.enabled).map(p => {
      if (!force && p.lastRefresh && now - p.lastRefresh < 5 * 60e3 && p.models && p.models.length) return null;
      return refreshProvider(p);
    }));
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// Local runtimes (Ollama / llama.cpp) are auto-registered when they answer, so a
// phone running llama-server or Ollama "just appears" in the model list.
async function autodetectLocal() {
  const probes = [
    { preset: 'ollama', url: cfg.OLLAMA_HOST + '/api/tags' },
    { preset: 'llamacpp', url: cfg.LOCAL_OAI_HOST + '/v1/models' }
  ];
  for (const pr of probes) {
    try {
      const exists = db.data.providers.find(p => p.auto === pr.preset);
      if (exists) continue;
      const r = await fetch(pr.url, { signal: AbortSignal.timeout(1500) });
      if (!r.ok) continue;
      const preset = PRESETS[pr.preset];
      const p = { id: db.uid(), type: preset.type, name: preset.name, baseUrl: preset.baseUrl, key: '', enabled: true,
        models: [], lastRefresh: 0, lastError: '', auto: pr.preset, createdAt: Date.now() };
      db.data.providers.push(p);
      await refreshProvider(p);
    } catch (e) { /* not running – fine */ }
  }
}

function publicModels() {
  const block = (db.data.settings.blocklist || []).map(s => String(s).toLowerCase()).filter(Boolean);
  const out = [];
  for (const p of db.data.providers) {
    if (!p.enabled) continue;
    if (p.auto && !cfg.LOCAL_MODELS) continue; // auto-detected local servers are off unless LOCAL_MODELS=1
    for (const m of p.models || []) {
      const hay = (m.id + ' ' + (m.name || '')).toLowerCase();
      if (block.some(b => hay.includes(b))) continue;
      if (/allam|arabic|playai|compound|orpheus|tts/.test(hay)) continue; // non-English or tool-only models
      out.push({ id: p.id + '::' + m.id, name: m.name || m.id, provider: p.name, pid: p.id, ok: !p.lastError, free: !!m.free, vision: !!m.vision,
        local: p.type === 'ollama' || isLoopback(p.baseUrl) });
    }
  }
  return out;
}

function findModel(modelId) {
  const i = String(modelId || '').indexOf('::');
  if (i < 0) return null;
  const p = db.data.providers.find(x => x.id === modelId.slice(0, i) && x.enabled);
  if (!p) return null;
  return { p, model: modelId.slice(i + 2) };
}

// ── streaming chat ─────────────────────────────────────────────────────────
// messages: [{role:'system'|'user'|'assistant', content:string, images?:[dataUrl]}]
// onDelta(text) is called for every chunk. Resolves with {text, usage?}.
async function streamChat({ provider: p, model, messages, signal, onDelta, onThink, params }) {
  const base = cleanBase(p.baseUrl);
  let url, body;
  if (p.type === 'anthropic') {
    const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
    const msgs = messages.filter(m => m.role !== 'system').map(m => {
      if (m.images && m.images.length) {
        const parts = m.images.map(d => { const mm = /^data:([^;]+);base64,(.*)$/.exec(d); return mm ? { type: 'image', source: { type: 'base64', media_type: mm[1], data: mm[2] } } : null; }).filter(Boolean);
        parts.push({ type: 'text', text: m.content || '.' });
        return { role: m.role, content: parts };
      }
      return { role: m.role, content: m.content || '.' };
    });
    url = base + '/messages';
    body = { model, max_tokens: 4096, stream: true, messages: msgs, ...(sys ? { system: sys } : {}) };
  } else {
    url = base + '/chat/completions';
    const msgs = messages.map(m => {
      if (m.images && m.images.length) {
        return { role: m.role, content: [{ type: 'text', text: m.content || ' ' }, ...m.images.map(d => ({ type: 'image_url', image_url: { url: d } }))] };
      }
      return { role: m.role, content: m.content };
    });
    body = { model, messages: msgs, stream: true, ...(params || {}) };
  }

  const r = await fetch(url, { method: 'POST', headers: authHeaders(p), body: JSON.stringify(body), signal });
  if (!r.ok) {
    const txt = await r.text();
    let msg = txt.slice(0, 300);
    try { const j = JSON.parse(txt); msg = j.error?.message || j.error || j.message || msg; } catch (e) {}
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.status = r.status;
    throw err;
  }
  const ctype = r.headers.get('content-type') || '';
  let full = '';
  // Non-streaming fallback (some servers ignore stream:true)
  if (!ctype.includes('text/event-stream') && !ctype.includes('ndjson') && !ctype.includes('stream')) {
    const j = await r.json();
    const t = p.type === 'anthropic' ? (j.content || []).map(c => c.text || '').join('') : (j.choices?.[0]?.message?.content || '');
    if (t) { full = t; onDelta(t); }
    return { text: full };
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const handle = (line) => {
    line = line.trim();
    if (!line.startsWith('data:')) return;
    const d = line.slice(5).trim();
    if (!d || d === '[DONE]') return;
    let j; try { j = JSON.parse(d); } catch (e) { return; }
    let t = '';
    if (p.type === 'anthropic') {
      if (j.type === 'content_block_delta' && j.delta && j.delta.text) t = j.delta.text;
      if (j.type === 'error') throw new Error(j.error?.message || 'Anthropic error');
    } else {
      if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
      t = j.choices?.[0]?.delta?.content || '';
      const rc = j.choices?.[0]?.delta?.reasoning_content || j.choices?.[0]?.delta?.reasoning;
      if (rc && onThink) onThink(rc.length);
    }
    if (t) { full += t; onDelta(t); }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
  }
  if (buf) handle(buf);
  return { text: full };
}

// quick check used when an admin adds a provider
async function testProvider(p) {
  const models = await discoverModels(p);
  return models;
}

// Pre-load providers from env vars so a fresh install can work immediately.
function seedFromEnv() {
  const env = (k) => (process.env[k] || '').split(',').map(s => s.trim()).filter(Boolean);
  const map = [['GROQ_API_KEYS', 'groq'], ['OPENROUTER_API_KEYS', 'openrouter'], ['OPENAI_API_KEYS', 'openai'],
    ['GEMINI_API_KEYS', 'gemini'], ['ANTHROPIC_API_KEYS', 'anthropic']];
  for (const [ev, preset] of map) {
    for (const key of env(ev)) {
      if (db.data.providers.some(p => p.key === key)) continue;
      const pr = PRESETS[preset];
      db.data.providers.push({ id: db.uid(), type: pr.type, name: pr.name, baseUrl: pr.baseUrl, key, enabled: true,
        models: [], lastRefresh: 0, lastError: '', createdAt: Date.now() });
    }
  }
  db.save();
}

function mask(k) { if (!k) return ''; return k.length <= 8 ? '••••' : k.slice(0, 3) + '…' + k.slice(-4); }

function adminView(p) {
  return { id: p.id, type: p.type, name: p.name, baseUrl: p.baseUrl, keyMask: mask(p.key), hasKey: !!p.key, enabled: p.enabled,
    models: (p.models || []).length, lastRefresh: p.lastRefresh || 0, lastError: p.lastError || '', auto: p.auto || '' };
}

module.exports = { PRESETS, discoverModels, refreshProvider, refreshAll, autodetectLocal, publicModels, findModel, streamChat,
  testProvider, detectKey, seedFromEnv, adminView, cleanBase };
