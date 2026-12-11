'use strict';
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const cfg = require('./lib/config');
const db = require('./lib/db');
const auth = require('./lib/auth');
const portal = require('./lib/portal');
const D = require('./lib/portal-data');
const providers = require('./lib/providers');
if (require('./lib/config').LOCAL_MODELS) require('./lib/bundled').restore();
const titans = require('./lib/titans-api');

const app = express();
app.disable('x-powered-by');
app.set('etag', 'strong');
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN' });
  next();
});

const BASE = D.BASE, S = D.S;
const html = (res, s) => res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).send(s);

// ── static, non-secret assets (fonts, portal css/js/images) ─────────────────
app.use('/assets', express.static(path.join(cfg.ROOT, 'public', 'assets'), { maxAge: '7d' }));
app.use(BASE + '/theme', express.static(path.join(cfg.ROOT, 'public', 'portal'), { maxAge: 0, etag: true }));

// ── seed data ───────────────────────────────────────────────────────────────
function seedUsers() {
  // 'yogi' was replaced by 'raj'; drop the old default account if nobody changed its password
  const old = db.data.users.findIndex(u => u.username === 'yogi' && u.hash === cfg.SEED_USERS[1].hash);
  if (old >= 0) db.data.users.splice(old, 1);
  for (const s of cfg.SEED_USERS) {
    if (!db.data.users.some(u => u.username === s.username)) {
      db.data.users.push({ id: db.uid(), username: s.username, role: s.role, hash: s.hash, active: true, createdAt: Date.now(), lastSeen: 0 });
    }
  }
  db.save();
}
function seedFiles() {
  const dir = path.join(cfg.ROOT, 'seed');
  if (!fs.existsSync(dir)) return;
  const admin = db.data.users.find(u => u.role === 'admin');
  fs.mkdirSync(cfg.UPLOAD_DIR, { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    if (db.data.files.some(x => x.name === f && x.seed)) continue;
    const stored = crypto.randomBytes(12).toString('hex');
    fs.copyFileSync(path.join(dir, f), path.join(cfg.UPLOAD_DIR, stored));
    db.data.files.push({ id: db.uid(), name: f, size: fs.statSync(path.join(dir, f)).size, mime: 'application/octet-stream',
      uid: admin.id, ts: Date.now(), stored, scope: 'drive', seed: true });
  }
  db.save();
}
seedUsers();
seedFiles();
providers.seedFromEnv();

// ── login: real username + password (bcrypt); one sign-in opens the portal and Today's Titans ──
const bcrypt = require('bcryptjs');
app.get(BASE + '/login/index.php', (req, res) => {
  if (auth.portalPass(req)) return res.redirect(S + '/dashboard.php');
  html(res, portal.login());
});
app.post(BASE + '/login/index.php', async (req, res) => {
  const fail = () => res.status(401).json({ ok: false, error: 'Invalid username or password' });
  const ip = auth.clientIp(req);
  const username = String((req.body && req.body.username) || '').trim().toLowerCase();
  const pw = String((req.body && req.body.password) || '');
  if (auth.rateLimit('login:' + ip, 40, 10 * 60e3) || auth.rateLimit('lu:' + username, 15, 10 * 60e3)) return res.status(429).json({ ok: false, error: 'Too many attempts. Please try later.' });
  const u = db.data.users.find(x => x.username === username);
  // always run bcrypt so timing does not reveal which usernames exist
  const ok = await bcrypt.compare(pw, u ? u.hash : cfg.SEED_USERS[0].hash);
  if (!u || !ok || u.active === false) return fail();
  const ttl = Math.max(cfg.PORTAL_TTL, cfg.SESSION_TTL);
  auth.setCookie(res, auth.PORTAL_COOKIE, auth.sign({ gate: 1, uid: u.id }, ttl), ttl);
  auth.setCookie(res, auth.TITANS_COOKIE, auth.sign({ uid: u.id }, ttl), ttl);
  u.lastSeen = Date.now(); db.save();
  res.json({ ok: true, next: S + '/dashboard.php' });
});

app.get(BASE + '/login/forgot_password.php', (req, res) => html(res, portal.pages.forgot()));
app.get(BASE + '/login/logout.php', (req, res) => {
  auth.clearCookie(res, auth.PORTAL_COOKIE); auth.clearCookie(res, auth.TITANS_COOKIE);
  if (req.query.x) return res.json({ ok: true });
  res.redirect(BASE + '/login/index.php');
});

// ── everything else in the portal needs the portal pass ─────────────────────
function needPortal(req, res, next) {
  if (auth.portalPass(req)) return next();
  res.redirect(BASE + '/login/index.php');
}
const P = (route, render) => app.get(route, needPortal, (req, res) => html(res, render(req)));
P(S + '/dashboard.php', () => portal.pages.dashboard());
P(S + '/assignments.php', () => portal.pages.assignments());
P(S + '/completedtasks.php', () => portal.pages.completed());
P(S + '/course_report.php', () => portal.pages.courseReport());
P(S + '/reports.php', () => portal.pages.reports());
P(S + '/report_view.php', req => portal.pages.reportView(String(req.query.c || 'Course').slice(0, 80)));
P(S + '/api.php', () => portal.pages.api());
P(S + '/studymaterial.php', () => portal.pages.study());
P(S + '/feedback.php', () => portal.pages.feedback());
P(BASE + '/login/change_password.php', () => portal.pages.changePassword());
P(BASE + '/index.php', () => portal.pages.home());
P(BASE + '/user/profile.php', () => portal.pages.profile());
P(BASE + '/mod/vpl/forms/edit.php', req => portal.pages.vpl(parseInt(req.query.id, 10) || 39517,
  String(req.query.t || (D.dashboard.find(x => String(x.id) === String(req.query.id)) || D.dashboard[0]).title).slice(0, 120)));

// Today's Titans hosts the workspace → needs isolation headers so the on-device model can use threads.
app.get(S + '/todays_titans.php', needPortal, (req, res) => {
  res.set({ 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  html(res, portal.pages.titans());
});
app.use(BASE + '/theme', (req, res, next) => next());

// Private API + app bundle (see lib/titans-api.js)
app.use(S + '/ttx', titans);

app.get('/', (req, res) => res.redirect(BASE + '/login/index.php'));
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));

// Plain "not found" that looks like a stock web server.
app.use((req, res) => {
  res.status(404).type('html').send(`<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML 2.0//EN">\n<html><head>\n<title>404 Not Found</title>\n</head><body>\n<h1>Not Found</h1>\n<p>The requested URL was not found on this server.</p>\n</body></html>\n`);
});
app.use((err, req, res, next) => { // eslint-disable-line
  if (res.headersSent) return;
  console.error('[error]', req.method, req.originalUrl.split('?')[0], err && err.message);
  res.status(err && err.status ? err.status : 500).json({ error: 'Server error' });
});

// ── start ───────────────────────────────────────────────────────────────────
// PORT=8000 (one port) or PORTS=80,81,82 (several at once). Every port listens on every IPv4 address of this device.
const http = require('http');
const PORTS = [...new Set(String(process.env.PORTS || cfg.PORT).split(/[,\s]+/).map(Number).filter(n => n > 0 && n < 65536))];
const up = [];
let started = false, pending = PORTS.length;
function onStarted() {
  const lanMod = require('./lib/lan');
  const banner = list => {
    const rows = ['TODAY\'S TITANS IS RUNNING', '', `On this device :  ` + up.map(p => `http://localhost:${p}`).join('  ')];
    if (list.length) {
      rows.push('', 'On ANY other phone / laptop on the same Wi-Fi, open:');
      list.forEach(a => up.forEach(p => rows.push(`   http://${a}:${p}`)));
      rows.push('', `IP address: ${list.join(', ')}     Port: ${up.join(', ')}`);
    } else rows.push('', 'No Wi-Fi address found - connect to Wi-Fi, then restart.');
    const w = Math.max(...rows.map(r => r.length)) + 4;
    console.log('\n  +' + '-'.repeat(w) + '+');
    rows.forEach(r => console.log('  |  ' + r.padEnd(w - 2) + '|'));
    console.log('  +' + '-'.repeat(w) + '+\n');
  };
  const D0 = require('./lib/db').data; if (D0.settings.lanIp !== undefined) { delete D0.settings.lanIp; require('./lib/db').save(); } // the address always follows the device's own network settings
  const list = () => lanMod.siteAddress(up[0]).detected;
  const lan = list();
  if (lan.length) banner(lan);
  else lanMod.probe(up[0], p => banner(p ? [p.address] : []));
  // an IPv4 address was added, removed or changed (network settings, new Wi-Fi): print the new box and update every open page
  let last = lan.join(',');
  const check = () => { const l = list(); if (l.length && l.join(',') !== last) { last = l.join(','); banner(l); require('./lib/hub').broadcast('net', { changed: true }); } };
  setInterval(check, 20000).unref();
  if (cfg.LOCAL_MODELS) providers.autodetectLocal().then(() => providers.refreshAll(true)).catch(() => {}); else providers.refreshAll(true).catch(() => {});
  if (cfg.LOCAL_MODELS) require('./lib/llama').autostart(titans.llamaReady).catch(() => {}); // starts llama.cpp with the best downloaded GGUF model, if any
}
for (const port of PORTS) {
  const srv = http.createServer(app);
  srv.keepAliveTimeout = 65000;
  srv.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use - skipped. Stop the other program using it.` : err.code === 'EACCES' ? `Port ${port} needs administrator rights - skipped (Windows: run as administrator; Android phones without root cannot use ports below 1024, use one like 8081).` : `Port ${port} failed: ` + err.message);
    if (--pending === 0 && !up.length) process.exit(1);
    if (pending === 0 && up.length && !started) { started = true; onStarted(); }
  });
  srv.listen(port, '0.0.0.0', () => { up.push(port); up.sort((x, y) => x - y); if (--pending === 0 && !started) { started = true; onStarted(); } });
}
module.exports = app;
