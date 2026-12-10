'use strict';
const crypto = require('crypto');
const cfg = require('./config');

// ── signed tokens (tiny JWT-like, HMAC-SHA256) ──────────────────────────────
function b64(s) { return Buffer.from(s).toString('base64url'); }
function sign(payload, ttlSec) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  const mac = crypto.createHmac('sha256', cfg.SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const i = token.indexOf('.');
  if (i < 1) return null;
  const body = token.slice(0, i), mac = token.slice(i + 1);
  const good = crypto.createHmac('sha256', cfg.SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch (e) { return null; }
}

// ── cookies ─────────────────────────────────────────────────────────────────
function parseCookies(req) {
  const out = {};
  const h = req.headers.cookie;
  if (!h) return out;
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAgeSec !== undefined) parts.push('Max-Age=' + maxAgeSec);
  const prev = res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  list.push(parts.join('; '));
  res.setHeader('Set-Cookie', list);
}
function clearCookie(res, name) { setCookie(res, name, '', 0); }

// Cookie names look like a normal Moodle install.
const PORTAL_COOKIE = 'MoodleSession50';
const TITANS_COOKIE = 'MoodleSessionTess';
const GATE_COOKIE = 'MOODLEID1_';

function portalPass(req) {
  const p = verify(parseCookies(req)[PORTAL_COOKIE]);
  return p && p.gate === 1 && p.uid ? p : null;
}
function titansSession(req) {
  const p = verify(parseCookies(req)[TITANS_COOKIE]);
  return p && p.uid ? p : null;
}

// ── tiny in-memory rate limiter ─────────────────────────────────────────────
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.t > windowMs) { b = { t: now, n: 0 }; buckets.set(key, b); }
  b.n++;
  return b.n > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.t > 3600e3) buckets.delete(k);
}, 600e3).unref();

function clientIp(req) { return (req.socket && req.socket.remoteAddress) || 'x'; }

module.exports = { sign, verify, parseCookies, setCookie, clearCookie, portalPass, titansSession, rateLimit, clientIp,
  PORTAL_COOKIE, TITANS_COOKIE, GATE_COOKIE };
