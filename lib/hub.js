'use strict';
// Server-Sent-Events hub: one long-lived stream per browser tab → instant chat.
const clients = new Map(); // uid -> Set<res>

function add(uid, res) {
  let s = clients.get(uid);
  const first = !s || s.size === 0;
  if (!s) { s = new Set(); clients.set(uid, s); }
  s.add(res);
  return first;
}
function remove(uid, res) {
  const s = clients.get(uid);
  if (!s) return false;
  s.delete(res);
  return s.size === 0;
}
function write(res, event, data) {
  try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch (e) {}
}
function sendTo(uid, event, data) {
  const s = clients.get(uid);
  if (s) for (const r of s) write(r, event, data);
}
function broadcast(event, data, exceptUid) {
  for (const [uid, s] of clients) { if (uid === exceptUid) continue; for (const r of s) write(r, event, data); }
}
function isOnline(uid) { const s = clients.get(uid); return !!(s && s.size); }
function onlineIds() { return [...clients.entries()].filter(([, s]) => s.size).map(([u]) => u); }
function kick(uid) { const s = clients.get(uid); if (s) { for (const r of s) { write(r, 'kick', {}); try { r.end(); } catch (e) {} } clients.delete(uid); } }

setInterval(() => { for (const s of clients.values()) for (const r of s) { try { r.write(': ping\n\n'); } catch (e) {} } }, 20000).unref();

module.exports = { add, remove, sendTo, broadcast, isOnline, onlineIds, kick };
