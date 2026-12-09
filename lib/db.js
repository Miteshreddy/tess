'use strict';
// Tiny in-memory JSON database with debounced, atomic persistence.
// Fast (no disk read per request) and dependency-free, so it runs on Android/Termux.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const FILE = path.join(cfg.DATA_DIR, 'db.json');

function fresh() {
  return {
    v: 2,
    seq: 0,
    users: [],
    global: [],          // [{id,uid,text,files,ts}]
    dms: {},             // "a:b" -> [{id,from,to,text,files,ts}]
    reads: {},           // uid -> { global: id, [peerId]: id }
    files: [],           // [{id,name,size,mime,uid,ts,stored,scope}]
    chats: [],           // [{id,uid,title,model,messages:[],createdAt,updatedAt}]
    providers: [],       // [{id,type,name,baseUrl,key,enabled,models:[],lastRefresh,lastError}]
    settings: {
      systemPrompt: 'You are a helpful, accurate and concise AI assistant. Use Markdown for formatting and fenced code blocks for code.',
      blocklist: ['qwen', 'deepseek', 'yi-', 'glm', 'baichuan', 'internlm', 'chatglm', 'minicpm', 'moonshot', 'kimi'],
      maxUploadMB: cfg.MAX_UPLOAD_MB
    }
  };
}

let data;
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (e) {
  if (fs.existsSync(FILE)) {
    try { fs.copyFileSync(FILE, FILE + '.corrupt-' + Date.now()); } catch (_) {}
  }
  data = fresh();
}
// forward-fill any missing keys
const base = fresh();
for (const k of Object.keys(base)) if (data[k] === undefined) data[k] = base[k];
for (const k of Object.keys(base.settings)) if (data.settings[k] === undefined) data.settings[k] = base.settings[k];

let timer = null;
let dirty = false;
function writeNow() {
  if (!dirty) return;
  dirty = false;
  const tmp = FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) {
    console.error('[db] save failed:', e.message);
    dirty = true;
  }
}
function save() {
  dirty = true;
  if (timer) return;
  timer = setTimeout(() => { timer = null; writeNow(); }, 250);
}
function flush() { if (timer) { clearTimeout(timer); timer = null; } writeNow(); }
process.on('exit', flush);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

function nextId() { return ++data.seq; }
function uid() { return require('crypto').randomBytes(9).toString('base64url'); }
function pairKey(a, b) { return a < b ? a + ':' + b : b + ':' + a; }

module.exports = { data, save, flush, nextId, uid, pairKey, FILE };
