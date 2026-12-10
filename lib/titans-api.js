'use strict';
// JSON / SSE API behind the locked "Today's Titans" workspace.
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const cfg = require('./config');
const auth = require('./auth');
const hub = require('./hub');
const providers = require('./providers');
const extract = require('./extract');
const offline = require('./offline');
const engine = require('./engine');
const llama = require('./llama');
const lan = require('./lan');
const llamaReady = async () => { await providers.autodetectLocal(); await providers.refreshAll(true); hub.broadcast('models', {}); };

const router = express.Router();
const D = db.data;
fs.mkdirSync(cfg.UPLOAD_DIR, { recursive: true });

// ── helpers ─────────────────────────────────────────────────────────────────
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const now = () => Date.now();
const userById = id => D.users.find(u => u.id === id);
const userByName = n => D.users.find(u => u.username === String(n || '').trim().toLowerCase());
function pubUser(u) {
  return { id: u.id, username: u.username, name: cap(u.username), role: u.role, active: u.active !== false,
    online: hub.isOnline(u.id), lastSeen: u.lastSeen || 0 };
}
function fileInfo(id) {
  const f = D.files.find(x => x.id === id);
  return f ? { id: f.id, name: f.name, size: f.size, mime: f.mime } : { id, name: '(deleted file)', size: 0, mime: '', gone: true };
}
function canAccessFile(u, f) {
  if (!f) return false;
  if (u.role === 'admin' || f.uid === u.id) return true;
  if (f.scope === 'drive' || f.scope === 'global') return true;
  if (f.scope && f.scope.startsWith('dm:')) return f.scope.slice(3) === u.id;
  return false;
}
function wrapMsg(m) { return { ...m, files: (m.files || []).map(fileInfo) }; }
function validFileIds(u, ids) {
  if (!Array.isArray(ids)) return [];
  return ids.filter(id => typeof id === 'string').slice(0, 10).filter(id => {
    const f = D.files.find(x => x.id === id); return f && canAccessFile(u, f);
  });
}
const clip = (s, n) => String(s || '').slice(0, n);
function markRead(uid, scope, id) {
  D.reads[uid] = D.reads[uid] || {};
  if ((D.reads[uid][scope] || 0) < id) { D.reads[uid][scope] = id; db.save(); }
}
function sanitizeName(n) {
  n = String(n || 'file').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_').trim();
  return n.slice(0, 120) || 'file';
}

// ── auth middleware ─────────────────────────────────────────────────────────
function needUser(req, res, next) {
  const s = auth.titansSession(req);
  const u = s && userById(s.uid);
  if (!u || u.active === false) return res.status(401).json({ error: 'locked' });
  if (req.method !== 'GET' && req.method !== 'HEAD' && !req.headers['x-tt']) return res.status(403).json({ error: 'bad request' });
  req.user = u;
  u.lastSeen = now();
  next();
}
function needAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

// ── login / logout / me ─────────────────────────────────────────────────────
router.post('/auth/login', async (req, res) => {
  if (!auth.portalPass(req)) return res.status(404).end();
  const ip = auth.clientIp(req);
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (auth.rateLimit('tl:' + ip, 20, 5 * 60e3) || auth.rateLimit('tu:' + username, 10, 5 * 60e3)) {
    return res.status(429).json({ error: 'Too many attempts. Wait a few minutes.' });
  }
  const u = userByName(username);
  // always run a bcrypt compare so timing does not reveal which usernames exist
  const ok = await bcrypt.compare(password, u ? u.hash : '$2b$10$BU9jJ4gjVCN7rCXNJMIiBunhj3TWoaWgZnqm2JJQwmvmsPC4mLBMq');
  if (!u || !ok || u.active === false) return res.status(401).json({ error: 'Invalid username or password' });
  auth.setCookie(res, auth.TITANS_COOKIE, auth.sign({ uid: u.id }, cfg.SESSION_TTL), cfg.SESSION_TTL);
  u.lastSeen = now(); db.save();
  res.json({ ok: true, me: pubUser(u) });
});
router.post('/auth/logout', (req, res) => {
  const s = auth.titansSession(req);
  auth.clearCookie(res, auth.TITANS_COOKIE);
  res.json({ ok: true });
});
router.get('/auth/me', (req, res) => {
  if (!auth.portalPass(req)) return res.status(404).end();
  const s = auth.titansSession(req);
  const u = s && userById(s.uid);
  if (!u || u.active === false) return res.json({ authed: false });
  res.json({ authed: true, me: pubUser(u) });
});

// everything below needs a logged-in Titans user
router.use((req, res, next) => {
  if (!auth.portalPass(req)) return res.status(404).end();
  next();
});

// ── private app assets (only served after login) ────────────────────────────
router.get('/app.js', needUser, (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'application/javascript; charset=utf-8' });
  res.sendFile(path.join(cfg.ROOT, 'private', 'app.js'));
});
router.get('/app.css', needUser, (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/css; charset=utf-8' });
  res.sendFile(path.join(cfg.ROOT, 'private', 'app.css'));
});
router.get('/llm-worker.js', needUser, (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'application/javascript; charset=utf-8',
    'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' });
  res.sendFile(path.join(cfg.ROOT, 'private', 'llm-worker.js'));
});
const coep = (req, res, next) => { res.set({ 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }); next(); };
router.use('/lm/vendor', needUser, coep, express.static(path.join(cfg.ROOT, 'vendor'), { maxAge: '7d', fallthrough: false }));
router.use('/lm/models', needUser, coep, express.static(cfg.MODEL_DIR, { maxAge: '7d', fallthrough: false }));

// ── bootstrap ───────────────────────────────────────────────────────────────
router.get('/boot', needUser, (req, res) => {
  const u = req.user;
  const reads = D.reads[u.id] || {};
  const unread = { global: 0, dm: {} };
  for (let i = D.global.length - 1; i >= 0; i--) {
    const m = D.global[i];
    if (m.id <= (reads.global || 0)) break;
    if (m.uid !== u.id) unread.global++;
  }
  for (const k of Object.keys(D.dms)) {
    const [a, b] = k.split(':');
    if (a !== u.id && b !== u.id) continue;
    const peer = a === u.id ? b : a;
    const last = reads[peer] || 0;
    const n = D.dms[k].filter(m => m.to === u.id && m.id > last).length;
    if (n) unread.dm[peer] = n;
  }
  res.json({ me: pubUser(u), users: D.users.filter(x => x.active !== false).map(pubUser), unread,
    settings: { maxUploadMB: D.settings.maxUploadMB, rollNo: cfg.ROLL_NO }, net: lan.siteAddress(cfg.PORT, D.settings.lanIp), online: hub.onlineIds() });
});

// ── realtime stream ─────────────────────────────────────────────────────────
router.get('/events', needUser, (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 1500\n\n');
  const u = req.user;
  const first = hub.add(u.id, res);
  res.write(`event: hello\ndata: ${JSON.stringify({ online: hub.onlineIds() })}\n\n`);
  if (first) hub.broadcast('presence', { uid: u.id, online: true }, u.id);
  req.on('close', () => {
    const last = hub.remove(u.id, res);
    if (last) setTimeout(() => {
      if (!hub.isOnline(u.id)) { u.lastSeen = now(); db.save(); hub.broadcast('presence', { uid: u.id, online: false, lastSeen: u.lastSeen }); }
    }, 2500);
  });
});

router.post('/typing', needUser, (req, res) => {
  const scope = String(req.body.scope || '');
  if (scope === 'global') hub.broadcast('typing', { uid: req.user.id, scope: 'global' }, req.user.id);
  else if (userById(scope)) hub.sendTo(scope, 'typing', { uid: req.user.id, scope: req.user.id });
  res.json({ ok: true });
});

router.post('/read', needUser, (req, res) => {
  const scope = String(req.body.scope || '');
  if (scope === 'global') markRead(req.user.id, 'global', D.seq);
  else if (userById(scope)) markRead(req.user.id, scope, D.seq);
  res.json({ ok: true });
});

// ── global chat ─────────────────────────────────────────────────────────────
router.get('/global', needUser, (req, res) => {
  const before = parseInt(req.query.before, 10) || Infinity;
  const limit = Math.min(parseInt(req.query.limit, 10) || 60, 200);
  const after = parseInt(req.query.after, 10) || 0;
  let list = D.global;
  if (after) list = list.filter(m => m.id > after);
  else list = list.filter(m => m.id < before).slice(-limit);
  res.json({ messages: list.map(wrapMsg), more: !after && D.global.filter(m => m.id < before).length > limit });
});
router.post('/global', needUser, (req, res) => {
  const text = clip(req.body.text, 8000).trim();
  const files = validFileIds(req.user, req.body.files);
  if (!text && !files.length) return res.status(400).json({ error: 'Empty message' });
  const m = { id: db.nextId(), uid: req.user.id, text, files, ts: now() };
  D.global.push(m);
  if (D.global.length > 5000) D.global.splice(0, D.global.length - 5000);
  markRead(req.user.id, 'global', m.id);
  db.save();
  const w = { ...wrapMsg(m), name: cap(req.user.username) };
  hub.broadcast('global', w);
  res.json(w);
});
router.delete('/global/:id', needUser, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const i = D.global.findIndex(m => m.id === id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  if (D.global[i].uid !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not allowed' });
  D.global.splice(i, 1); db.save();
  hub.broadcast('del', { scope: 'global', id });
  res.json({ ok: true });
});

// ── direct messages ─────────────────────────────────────────────────────────
router.get('/dm/:peer', needUser, (req, res) => {
  const peer = req.params.peer;
  if (!userById(peer)) return res.status(404).json({ error: 'No such user' });
  const arr = D.dms[db.pairKey(req.user.id, peer)] || [];
  const before = parseInt(req.query.before, 10) || Infinity;
  const after = parseInt(req.query.after, 10) || 0;
  const limit = Math.min(parseInt(req.query.limit, 10) || 60, 200);
  let list = after ? arr.filter(m => m.id > after) : arr.filter(m => m.id < before).slice(-limit);
  res.json({ messages: list.map(wrapMsg), more: !after && arr.filter(m => m.id < before).length > limit });
});
router.post('/dm/:peer', needUser, (req, res) => {
  const peer = userById(req.params.peer);
  if (!peer || peer.active === false) return res.status(404).json({ error: 'No such user' });
  const text = clip(req.body.text, 8000).trim();
  const files = validFileIds(req.user, req.body.files);
  if (!text && !files.length) return res.status(400).json({ error: 'Empty message' });
  const key = db.pairKey(req.user.id, peer.id);
  const m = { id: db.nextId(), from: req.user.id, to: peer.id, text, files, ts: now() };
  (D.dms[key] = D.dms[key] || []).push(m);
  for (const f of files) { const rec = D.files.find(x => x.id === f); if (rec && rec.uid === req.user.id && rec.scope === 'chat') rec.scope = 'dm:' + peer.id; }
  markRead(req.user.id, peer.id, m.id);
  db.save();
  const w = wrapMsg(m);
  hub.sendTo(peer.id, 'dm', w);
  hub.sendTo(req.user.id, 'dm', w); // other tabs of the sender
  res.json(w);
});
router.delete('/dm/:peer/:id', needUser, (req, res) => {
  const key = db.pairKey(req.user.id, req.params.peer);
  const arr = D.dms[key] || [];
  const id = parseInt(req.params.id, 10);
  const i = arr.findIndex(m => m.id === id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  if (arr[i].from !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not allowed' });
  arr.splice(i, 1); db.save();
  hub.sendTo(req.params.peer, 'del', { scope: req.user.id, id });
  hub.sendTo(req.user.id, 'del', { scope: req.params.peer, id });
  res.json({ ok: true });
});

// ── files ───────────────────────────────────────────────────────────────────
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, cfg.UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex'))
  }),
  limits: { fileSize: 500 * 1024 * 1024, files: 10 }
});
router.post('/files', needUser, (req, res, next) => {
  upload.array('files', 10)(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    const max = (D.settings.maxUploadMB || cfg.MAX_UPLOAD_MB) * 1024 * 1024;
    const scopeIn = String(req.query.scope || 'drive');
    const scope = ['drive', 'global', 'chat', 'ai'].includes(scopeIn) ? scopeIn : 'drive';
    const out = [];
    for (const f of req.files || []) {
      if (f.size > max) { try { fs.unlinkSync(f.path); } catch (e) {} continue; }
      const rec = { id: db.uid(), name: sanitizeName(Buffer.from(f.originalname, 'latin1').toString('utf8')), size: f.size,
        mime: f.mimetype || 'application/octet-stream', uid: req.user.id, ts: now(), stored: f.filename, scope };
      D.files.push(rec); out.push(rec);
    }
    if (!out.length) return res.status(400).json({ error: `No file accepted (limit ${D.settings.maxUploadMB} MB each)` });
    db.save();
    if (scope === 'drive') hub.broadcast('files', { by: req.user.id });
    res.json({ files: out.map(r => ({ ...fileInfo(r.id), uid: r.uid, ts: r.ts })) });
  });
});
router.get('/files', needUser, (req, res) => {
  const list = D.files.filter(f => (f.scope === 'drive' || f.scope === 'global') && canAccessFile(req.user, f))
    .sort((a, b) => b.ts - a.ts).map(f => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, ts: f.ts, uid: f.uid,
      by: (userById(f.uid) ? cap(userById(f.uid).username) : 'Unknown'), mine: f.uid === req.user.id }));
  res.json({ files: list });
});
const INLINE_OK = /^(image\/(png|jpe?g|gif|webp)|application\/pdf|text\/plain)$/;
router.get('/files/:id', needUser, (req, res) => {
  const f = D.files.find(x => x.id === req.params.id);
  if (!f || !canAccessFile(req.user, f)) return res.status(404).end();
  const fp = path.join(cfg.UPLOAD_DIR, f.stored);
  if (!fs.existsSync(fp)) return res.status(404).end();
  const inline = req.query.inline === '1' && INLINE_OK.test(f.mime);
  res.set({ 'Content-Type': inline ? f.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'private, max-age=3600' });
  res.sendFile(fp);
});
router.delete('/files/:id', needUser, (req, res) => {
  const i = D.files.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  const f = D.files[i];
  if (f.uid !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not allowed' });
  D.files.splice(i, 1);
  try { fs.unlinkSync(path.join(cfg.UPLOAD_DIR, f.stored)); } catch (e) {}
  db.save();
  hub.broadcast('files', { by: req.user.id });
  res.json({ ok: true });
});

// ── AI models ───────────────────────────────────────────────────────────────
const offlinePublic = () => offline.status().map(t => ({ key: t.key, label: t.label, repo: t.repo, note: t.note, kind: t.kind, gpuOnly: t.gpuOnly, hostOnly: t.hostOnly,
  system: t.system, max: t.max, temp: t.temp, rep: t.rep, installed: t.installed, sizeMB: t.sizeMB,
  dtypes: Object.fromEntries(Object.entries(t.dtypes).map(([k, v]) => [k, { installed: v.installed, sizeMB: v.sizeMB, job: { state: v.job.state, done: v.job.done || 0, total: v.job.total || 0, error: v.job.error || '' } }])) }));
// any signed-in member may fetch an on-device model (one click from the model picker)
router.get('/llama', needUser, (req, res) => res.json({ llama: llama.status() }));
router.get('/host', needUser, (req, res) => res.json({ engine: engine.status(), host: engine.models() }));
router.get('/offline', needUser, (req, res) => res.json({ offline: offlinePublic() }));
router.post('/offline/:key/download', needUser, (req, res) => {
  if (!offline.TIERS[req.params.key]) return res.status(404).json({ error: 'Unknown model' });
  offline.download(req.params.key, () => {}, req.body && req.body.dtype);
  res.json({ ok: true });
});
router.get('/models', needUser, async (req, res) => {
  const force = req.query.refresh === '1';
  const p = providers.refreshAll(force); // no broadcast here: clients refetch on 'models' events, that would loop
  const stale = D.providers.some(x => x.enabled && (!x.lastRefresh || !(x.models || []).length));
  if (force || stale) await Promise.race([p, new Promise(r => setTimeout(r, force ? 20000 : 4000))]);
  const L = cfg.LOCAL_MODELS;
  res.json({ models: providers.publicModels(), offline: L ? offlinePublic() : [], host: L ? engine.models() : [], engine: L ? engine.status() : { supported: false }, llama: L ? llama.status() : { tiers: [] },
    hasProviders: D.providers.some(x => x.enabled) });
});

// ── AI chats ────────────────────────────────────────────────────────────────
const myChat = (req) => D.chats.find(c => c.id === req.params.id && c.uid === req.user.id);
router.get('/chats', needUser, (req, res) => {
  res.json({ chats: D.chats.filter(c => c.uid === req.user.id).sort((a, b) => b.updatedAt - a.updatedAt)
    .map(c => ({ id: c.id, title: c.title, model: c.model, updatedAt: c.updatedAt })) });
});
router.post('/chats', needUser, (req, res) => {
  const c = { id: db.uid(), uid: req.user.id, title: 'New chat', model: clip(req.body.model, 300), messages: [], createdAt: now(), updatedAt: now() };
  D.chats.push(c); db.save();
  res.json({ id: c.id, title: c.title, model: c.model, updatedAt: c.updatedAt });
});
router.get('/chats/:id', needUser, (req, res) => {
  const c = myChat(req); if (!c) return res.status(404).json({ error: 'Not found' });
  res.json({ ...c, messages: c.messages.map(wrapMsg) });
});
router.patch('/chats/:id', needUser, (req, res) => {
  const c = myChat(req); if (!c) return res.status(404).json({ error: 'Not found' });
  if (typeof req.body.title === 'string') c.title = clip(req.body.title, 80).trim() || c.title;
  if (typeof req.body.model === 'string') c.model = clip(req.body.model, 300);
  db.save(); res.json({ ok: true });
});
router.delete('/chats/:id', needUser, (req, res) => {
  const i = D.chats.findIndex(c => c.id === req.params.id && c.uid === req.user.id);
  if (i >= 0) { D.chats.splice(i, 1); db.save(); }
  res.json({ ok: true });
});

const textCache = new Map();
async function attachmentFor(f) {
  const k = f.id;
  if (textCache.has(k)) return textCache.get(k);
  const r = await extract.readAttachment(f);
  textCache.set(k, r);
  if (textCache.size > 100) textCache.delete(textCache.keys().next().value);
  return r;
}

const LANG_RULE = 'Always answer in English only, whatever language other text is in. ' +
  'You are an expert competitive programmer. For coding / LeetCode problems: give the key idea in 2-4 short lines, then ONE complete, correct, ' +
  'efficient solution in a single fenced code block in the language the user asked for (Python if they did not say; for Java use class Solution with the LeetCode method signature), ' +
  'then time and space complexity. Check edge cases before answering. No filler.\n\n';
async function buildContext(chat, user, uptoIndex, charBudget) {
  const sys = LANG_RULE + (D.settings.systemPrompt || '') + `\n\nYou are talking to ${cap(user.username)}. Today is ${new Date().toDateString()}.`;
  const out = [{ role: 'system', content: sys }];
  let budget = charBudget || 30000;
  const picked = [];
  for (let i = uptoIndex; i >= 0; i--) {
    const m = chat.messages[i];
    const len = (m.content || '').length + 200;
    if (budget - len < 0 && picked.length) break;
    budget -= len; picked.unshift(m);
  }
  for (let i = 0; i < picked.length; i++) {
    const m = picked[i];
    let content = m.content || '';
    const images = [];
    if (m.role === 'user' && m.files && m.files.length) {
      for (const fi of m.files) {
        const rec = D.files.find(x => x.id === fi.id);
        if (!rec) { content += `\n\n[Attached file "${fi.name}" is no longer available]`; continue; }
        const a = await attachmentFor(rec);
        if (a.text) content += `\n\n--- Attached file: ${rec.name} ---\n${clip(a.text, 15000)}\n--- end of ${rec.name} ---`;
        if (a.image && i === picked.length - 1) images.push(a.image);
        else if (a.image) content += `\n\n[Image attached earlier: ${rec.name}]`;
      }
    }
    out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content, ...(images.length ? { images } : {}) });
  }
  return out;
}

// Cloud models: small enough requests for free tiers, wait-and-retry on rate limits, then fall back to a sibling model.
const FALLBACKS = { 'openai/gpt-oss-120b': ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile'], 'openai/gpt-oss-20b': ['llama-3.3-70b-versatile'] };
function retryAfter(e) { const m = /try again in ([\d.]+)\s*(ms|s|m)/i.exec(e.message || ''); if (!m) return 8; const v = parseFloat(m[1]); return m[2] === 'ms' ? v / 1000 : m[2] === 'm' ? v * 60 : v; }
function friendly(e, p) {
  if (!e) return new Error('Model error');
  if (!e.status && /fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|timed? ?out/i.test(e.message || '')) return new Error('Could not reach ' + (p && p.name || 'the AI service') + '. Check the internet connection, or pick another model.');
  if (e.status === 401 || e.status === 403) return new Error((p && p.name || 'The provider') + ' rejected the API key. Add a new key in Settings.');
  return e;
}
async function cloudStream(found, messages, ctl, lt, onDelta, onWait, sofar) {
  const groq = /groq\.com/.test(found.p.baseUrl || '');
  let params = lt ? (lt.reasoning ? { temperature: 0.8, top_p: 0.95, max_tokens: 6000 } : { temperature: 0.15, top_p: 0.9, repeat_penalty: 1.0, max_tokens: 2048 }) : undefined; // sampling the model makers recommend
  // reasoning models think inside <think>…</think> first: hide that, show only the answer, and tell the page it is thinking
  if (lt) {
    const out = onDelta; let buf = '', inThink = false, seen = false, thought = 0;
    onDelta = t => {
      buf += t;
      for (;;) {
        if (inThink) { const e = buf.indexOf('</think>'); if (e < 0) { thought += buf.length; buf = buf.slice(-8); onThinkUI(thought); return; } buf = buf.slice(e + 8).replace(/^\s+/, ''); inThink = false; continue; }
        if (!seen) { const s0 = buf.indexOf('<think>'); if (s0 >= 0) { seen = true; inThink = true; buf = buf.slice(s0 + 7); continue; } if (buf.length < 8 && '<think>'.startsWith(buf.trimStart())) return; seen = true; }
        if (buf) { out(buf); buf = ''; } return;
      }
    };
  }
  { const ow = onWait; let last = 0; onWait = n => { if (n >= 0) return ow(n); const t = Date.now(); if (t - last > 1000) { last = t; ow(n); } }; }
  function onThinkUI(n) { onWait(-Math.max(1, Math.round(n / 4))); }
  const have = id => (found.p.models || []).some(x => (x.id || x) === id);
  const models = [found.model].concat((FALLBACKS[found.model] || []).filter(have));
  let lastErr;
  for (const model of models) {
    if (groq || /gpt-oss/.test(model)) params = { max_tokens: groq ? 4000 : 8000, temperature: 0.3, ...(/gpt-oss/.test(model) ? { reasoning_effort: 'medium' } : {}) };
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await providers.streamChat({ provider: found.p, model, messages, signal: ctl.signal, params, onDelta: t => onDelta(t), onThink: n => onWait(-n) }); }
      catch (e) {
        lastErr = e;
        if (ctl.signal.aborted || sofar()) throw e;            // never mix two answers
        const rate = e.status === 429 || e.status === 413 || /rate limit|too many requests|tokens per minute/i.test(e.message || '');
        const bad = e.status === 400 && /reasoning_effort/i.test(e.message || '');
        if (bad && params) { delete params.reasoning_effort; continue; }
        if (!rate) {
          const alt = (!e.status || e.status >= 500) && D.providers.find(x => x.enabled && x.id !== found.p.id && (x.models || []).some(mm => (mm.id || mm) === model));
          if (alt) { found = { p: alt, model }; attempt--; continue; }
          throw friendly(e, found.p);
        }
        const wait = retryAfter(e);
        if (wait > 25 || attempt === 2) break;                 // long wait: try the next model instead
        onWait(Math.ceil(wait)); await new Promise(r => setTimeout(r, Math.ceil(wait * 1000) + 300));
      }
    }
  }
  if (!lastErr || !(lastErr.status === 429 || lastErr.status === 413)) throw friendly(lastErr, found.p);
  const err = new Error('The free API limit is used up for the moment. Wait a minute and send again, or add another API key in Settings.'); err.cause = lastErr; throw err;
}

router.post('/chats/:id/send', needUser, async (req, res) => {
  const chat = myChat(req); if (!chat) return res.status(404).json({ error: 'Not found' });
  const text = clip(req.body.text, 20000).trim();
  const files = validFileIds(req.user, req.body.files);
  const regenerate = !!req.body.regenerate;
  const modelId = clip(req.body.model || chat.model, 300);
  if (!regenerate && !text && !files.length) return res.status(400).json({ error: 'Empty message' });
  const hostKey = modelId.startsWith('host::') ? modelId.slice(6) : '';
  const found = hostKey ? null : providers.findModel(modelId);
  if (hostKey ? !engine.models().some(x => x.key === hostKey) : !found) return res.status(400).json({ error: 'That model is not available. Pick another one from the model list.' });

  if (regenerate) {
    while (chat.messages.length && chat.messages[chat.messages.length - 1].role === 'assistant') chat.messages.pop();
    if (!chat.messages.length) return res.status(400).json({ error: 'Nothing to regenerate' });
  } else {
    const um = { id: db.uid(), role: 'user', content: text, ts: now(), files: files.map(fileInfo).map(({ id, name, size, mime }) => ({ id, name, size, mime })) };
    chat.messages.push(um);
    for (const f of files) { const rec = D.files.find(x => x.id === f); if (rec && rec.scope === 'chat') rec.scope = 'ai'; }
    if (chat.title === 'New chat') chat.title = clip(text || (um.files[0] && um.files[0].name) || 'New chat', 48);
  }
  chat.model = modelId; chat.updatedAt = now(); db.save();

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  const send = o => { try { res.write(JSON.stringify(o) + '\n'); } catch (e) {} };
  send({ t: 'start', title: chat.title, userMsg: regenerate ? null : wrapMsg(chat.messages[chat.messages.length - 1]) });

  const ctl = new AbortController();
  let closed = false;
  res.on('close', () => { if (!res.writableEnded) { closed = true; ctl.abort(); } });
  let acc = '';
  const finish = (stopped, err) => {
    if (acc || !err) {
      const am = { id: db.uid(), role: 'assistant', content: acc, ts: now(), model: modelId, ...(stopped ? { stopped: true } : {}) };
      if (acc) chat.messages.push(am);
      chat.updatedAt = now(); db.save();
      return am;
    }
    return null;
  };
  try {
    const isLlama = !!(found && found.p && found.p.auto === 'llamacpp');
    const messages = await buildContext(chat, req.user, chat.messages.length - 1, isLlama ? llama.ctxChars() : (/groq\.com/.test((found && found.p.baseUrl) || '') ? 9000 : 0));
    const lt = isLlama ? llama.tierByAlias(found.model) : null;
    if (lt && lt.system) messages[0] = { role: 'system', content: lt.system + '\n\n' + messages[0].content.slice(LANG_RULE.length) }; // phone model: LeetCode prompt + chat details
    if (hostKey) {
      const tier = offline.TIERS[hostKey];
      if (tier.system) messages[0] = { role: 'system', content: tier.system };
      await engine.stream(hostKey, messages, { signal: ctl.signal, onQueue: n => { if (n > 1) send({ t: 'q', n }); }, onDelta: t => { acc += t; send({ t: 'd', v: t }); } });
    } else await cloudStream(found, messages, ctl, lt, t => { acc += t; send({ t: 'd', v: t }); }, n => send({ t: 'q', n, wait: true }), () => acc);
    const am = finish(false);
    if (!acc) { send({ t: 'err', error: 'The model returned an empty reply. Try again or pick another model.' }); }
    else send({ t: 'done', msg: am, title: chat.title });
  } catch (e) {
    if (ctl.signal.aborted) { finish(true, e); }
    else {
      const am = finish(false, e);
      send({ t: 'err', error: (e.message || 'Model error').slice(0, 400), partial: am || undefined });
    }
  }
  if (!closed) res.end();
});

// For the on-device (browser) model: the browser generated the answer, we just store it.
router.post('/chats/:id/append', needUser, (req, res) => {
  const chat = myChat(req); if (!chat) return res.status(404).json({ error: 'Not found' });
  const msgs = Array.isArray(req.body.messages) ? req.body.messages.slice(0, 4) : [];
  for (const m of msgs) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const rec = { id: db.uid(), role: m.role, content: clip(m.content, 30000), ts: now(), files: [], ...(m.role === 'assistant' ? { model: clip(req.body.model, 200) } : {}) };
    if (m.stopped) rec.stopped = true;
    chat.messages.push(rec);
    if (m.role === 'user' && chat.title === 'New chat') chat.title = clip(m.content, 48) || 'New chat';
  }
  if (req.body.model) chat.model = clip(req.body.model, 300);
  chat.updatedAt = now(); db.save();
  res.json({ title: chat.title });
});
router.post('/chats/:id/trim', needUser, (req, res) => { // drop last assistant message (used before a local regenerate)
  const chat = myChat(req); if (!chat) return res.status(404).json({ error: 'Not found' });
  while (chat.messages.length && chat.messages[chat.messages.length - 1].role === 'assistant') chat.messages.pop();
  db.save(); res.json({ ok: true });
});

// ── admin: users ────────────────────────────────────────────────────────────
const adm = express.Router();
// Only managing users is admin-only; every signed-in member can manage AI providers, models and settings.
router.use('/admin', needUser, (req, res, next) => (/^\/users(\/|$)/.test(req.path) ? needAdmin(req, res, next) : next()), adm);
const NAME_RE = /^[a-z0-9][a-z0-9_.-]{1,23}$/;
adm.get('/users', (req, res) => res.json({ users: D.users.map(u => ({ ...pubUser(u), createdAt: u.createdAt || 0 })) }));
adm.post('/users', async (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const role = req.body.role === 'admin' ? 'admin' : 'user';
  if (!NAME_RE.test(username)) return res.status(400).json({ error: 'Username: 2-24 chars, letters/numbers/._-' });
  if (password.length < 4 || password.length > 100) return res.status(400).json({ error: 'Password must be at least 4 characters' });
  if (userByName(username)) return res.status(400).json({ error: 'That username already exists' });
  const u = { id: db.uid(), username, role, hash: await bcrypt.hash(password, 10), active: true, createdAt: now(), lastSeen: 0 };
  D.users.push(u); db.save();
  hub.broadcast('users', {});
  res.json({ user: pubUser(u) });
});
adm.patch('/users/:id', async (req, res) => {
  const u = userById(req.params.id); if (!u) return res.status(404).json({ error: 'Not found' });
  const admins = D.users.filter(x => x.role === 'admin' && x.active !== false);
  if (typeof req.body.password === 'string' && req.body.password) {
    if (req.body.password.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' });
    u.hash = await bcrypt.hash(req.body.password, 10);
  }
  if (typeof req.body.active === 'boolean') {
    if (!req.body.active && u.id === req.user.id) return res.status(400).json({ error: "You can't disable yourself" });
    if (!req.body.active && u.role === 'admin' && admins.length <= 1) return res.status(400).json({ error: 'Keep at least one active admin' });
    u.active = req.body.active;
    if (!u.active) hub.kick(u.id);
  }
  if (req.body.role === 'admin' || req.body.role === 'user') {
    if (u.role === 'admin' && req.body.role === 'user' && admins.length <= 1) return res.status(400).json({ error: 'Keep at least one admin' });
    u.role = req.body.role;
  }
  db.save(); hub.broadcast('users', {});
  res.json({ user: pubUser(u) });
});
adm.delete('/users/:id', (req, res) => {
  const u = userById(req.params.id); if (!u) return res.status(404).json({ error: 'Not found' });
  if (u.id === req.user.id) return res.status(400).json({ error: "You can't delete yourself" });
  if (u.role === 'admin' && D.users.filter(x => x.role === 'admin').length <= 1) return res.status(400).json({ error: 'Keep at least one admin' });
  hub.kick(u.id);
  D.users = D.users.filter(x => x.id !== u.id);
  D.chats = D.chats.filter(c => c.uid !== u.id);
  for (const k of Object.keys(D.dms)) if (k.split(':').includes(u.id)) delete D.dms[k];
  delete D.reads[u.id];
  db.data.users = D.users; // keep reference in sync (D is db.data)
  db.save(); hub.broadcast('users', {});
  res.json({ ok: true });
});

// ── admin: AI providers ─────────────────────────────────────────────────────
adm.get('/providers', (req, res) => res.json({ providers: D.providers.map(providers.adminView), presets: providers.PRESETS }));
adm.post('/providers', async (req, res) => {
  // just an API key: find out which company it belongs to
  if (!req.body.preset || req.body.preset === 'auto') {
    const key = clip(req.body.key, 400).trim();
    if (!key) return res.status(400).json({ error: 'Paste an API key' });
    if (D.providers.some(x => x.key === key)) return res.status(400).json({ error: 'This key is already added' });
    let det; try { det = await providers.detectKey(key); } catch (e) { return res.status(400).json({ error: e.message || String(e) }); }
    const pr = providers.PRESETS[det.id];
    const p = { id: db.uid(), type: pr.type, name: pr.name, baseUrl: pr.baseUrl, key, enabled: true, models: det.models, lastRefresh: now(), lastError: '', createdAt: now() };
    D.providers.push(p); db.save(); hub.broadcast('models', {});
    return res.json({ provider: providers.adminView(p), detected: pr.name });
  }
  const preset = providers.PRESETS[req.body.preset] || providers.PRESETS.custom;
  const p = { id: db.uid(), type: preset.type, name: clip(req.body.name, 60).trim() || preset.name,
    baseUrl: providers.cleanBase(req.body.baseUrl || preset.baseUrl), key: clip(req.body.key, 400).trim(), enabled: true,
    models: [], lastRefresh: 0, lastError: '', createdAt: now() };
  if (!/^https?:\/\//i.test(p.baseUrl)) return res.status(400).json({ error: 'Base URL must start with http:// or https://' });
  if (p.type !== 'ollama' && !p.key && !/^https?:\/\/(localhost|127\.|10\.|192\.168\.)/i.test(p.baseUrl)) return res.status(400).json({ error: 'API key required' });
  try { p.models = await providers.testProvider(p); }
  catch (e) {
    if (!req.body.force) return res.status(400).json({ error: `Could not reach the provider: ${e.message || e}`, canForce: true });
    p.lastError = e.message;
  }
  p.lastRefresh = now();
  D.providers.push(p); db.save();
  hub.broadcast('models', {});
  res.json({ provider: providers.adminView(p) });
});
adm.patch('/providers/:id', async (req, res) => {
  const p = D.providers.find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'Not found' });
  if (typeof req.body.enabled === 'boolean') p.enabled = req.body.enabled;
  if (typeof req.body.name === 'string' && req.body.name.trim()) p.name = clip(req.body.name, 60).trim();
  if (typeof req.body.baseUrl === 'string' && req.body.baseUrl.trim()) p.baseUrl = providers.cleanBase(req.body.baseUrl);
  if (typeof req.body.key === 'string' && req.body.key.trim()) p.key = clip(req.body.key, 400).trim();
  db.save();
  if (p.enabled && (req.body.key || req.body.baseUrl)) await providers.refreshProvider(p);
  hub.broadcast('models', {});
  res.json({ provider: providers.adminView(p) });
});
adm.delete('/providers/:id', (req, res) => {
  D.providers = D.providers.filter(x => x.id !== req.params.id);
  db.data.providers = D.providers; db.save();
  hub.broadcast('models', {});
  res.json({ ok: true });
});
adm.post('/providers/:id/refresh', async (req, res) => {
  const p = D.providers.find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'Not found' });
  await providers.refreshProvider(p);
  hub.broadcast('models', {});
  res.json({ provider: providers.adminView(p) });
});

// ── admin: settings / maintenance / offline model ───────────────────────────
adm.get('/settings', (req, res) => res.json({ settings: D.settings, net: lan.siteAddress(cfg.PORT, D.settings.lanIp) }));
adm.put('/settings', (req, res) => {
  const s = D.settings;
  if (typeof req.body.systemPrompt === 'string') s.systemPrompt = clip(req.body.systemPrompt, 4000);
  if (Array.isArray(req.body.blocklist)) s.blocklist = req.body.blocklist.map(x => clip(x, 40).trim().toLowerCase()).filter(Boolean).slice(0, 50);
  if (typeof req.body.lanIp === 'string') {
    const ip = req.body.lanIp.trim();
    if (ip && !(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && ip.split('.').every(n => +n <= 255))) return res.status(400).json({ error: 'Enter an IPv4 address like 192.168.1.23, or leave it empty for automatic.' });
    s.lanIp = ip; hub.broadcast('net', lan.siteAddress(cfg.PORT, ip)); if (lan.onChange) lan.onChange();
  }
  if (Number(req.body.maxUploadMB) > 0) s.maxUploadMB = Math.min(500, Math.floor(Number(req.body.maxUploadMB)));
  db.save(); hub.broadcast('models', {});
  res.json({ settings: s });
});
adm.post('/global/clear', (req, res) => {
  D.global.length = 0; db.save();
  hub.broadcast('cleared', { scope: 'global' });
  res.json({ ok: true });
});
adm.post('/llama/download', (req, res) => {
  const key = req.body && req.body.key; if (!llama.TIERS[key]) return res.status(404).json({ error: 'Unknown model' });
  llama.download(key, llamaReady).then(() => res.json({ ok: true })).catch(e => res.status(400).json({ error: e.message }));
});
adm.post('/llama/start', (req, res) => {
  const key = req.body && req.body.key; if (!llama.TIERS[key]) return res.status(404).json({ error: 'Unknown model' });
  llama.start(key, llamaReady).catch(() => {}); res.json({ ok: true });
});
adm.post('/llama/install-binary', (req, res) => { llama.installBinary().then(() => res.json({ llama: llama.status() })).catch(e => res.status(400).json({ error: e.message })); });
adm.post('/host/install', (req, res) => { engine.install().then(() => res.json({ engine: engine.status() })).catch(e => res.status(400).json({ error: e.message })); });
adm.get('/offline', (req, res) => res.json({ models: offline.status() }));
adm.post('/offline/:key', (req, res) => {
  if (!offline.TIERS[req.params.key]) return res.status(404).json({ error: 'Unknown model' });
  offline.download(req.params.key, () => {}, req.body && req.body.dtype);
  res.json({ ok: true });
});

module.exports = router;
module.exports.pubUser = pubUser;
module.exports.llamaReady = llamaReady;
