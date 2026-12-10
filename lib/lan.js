'use strict';
// Addresses other devices on the same Wi-Fi / network can use to reach this server.
// On Android (Termux) Node often cannot read the network list (permission error or empty list),
// so we fall back to the `ip` / `ifconfig` commands and finally to a UDP routing probe.
const os = require('os');
const cp = require('child_process');

function rankOf(a) {
  return /^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3;
}
function usable(a) {
  return /^\d+\.\d+\.\d+\.\d+$/.test(a) && !a.startsWith('127.') && !a.startsWith('169.254.') && a !== '0.0.0.0';
}
function fromOs() {
  const out = [];
  let nets = {};
  try { nets = os.networkInterfaces() || {}; } catch (e) { return out; }
  for (const name of Object.keys(nets)) for (const n of nets[name] || []) {
    if (n.family !== 'IPv4' && n.family !== 4) continue;
    if (n.internal || !usable(n.address)) continue;
    out.push({ name, address: n.address });
  }
  return out;
}
function run(cmd, args) {
  try { return cp.execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return ''; }
}
function fromIp(text) { // `ip -4 -o addr` lines:  "3: wlan0    inet 192.168.1.23/24 brd ..."
  const out = [];
  for (const m of String(text).matchAll(/^\d+:\s+(\S+)\s+inet\s+(\d+\.\d+\.\d+\.\d+)/gm)) if (usable(m[2])) out.push({ name: m[1], address: m[2] });
  return out;
}
function fromIfconfig(text) { // blocks "wlan0: flags=...\n inet 192.168.1.23 netmask ..."
  const out = [];
  let name = '';
  for (const line of String(text).split('\n')) {
    const h = line.match(/^(\S+?):?\s+(flags|Link)/);
    if (h) name = h[1];
    const m = line.match(/inet (?:addr:)?(\d+\.\d+\.\d+\.\d+)/);
    if (m && usable(m[1])) out.push({ name: name || 'net', address: m[1] });
  }
  return out;
}
function addresses(port) {
  let list = fromOs();
  if (!list.length) list = fromIp(run('ip', ['-4', '-o', 'addr']));
  if (!list.length) list = fromIfconfig(run('ifconfig', []));
  if (!list.length) list = fromIfconfig(run('/system/bin/ifconfig', []));
  const seen = new Set();
  return list.filter(n => !seen.has(n.address) && seen.add(n.address))
    .map(n => ({ ...n, url: `http://${n.address}:${port}/`, rank: rankOf(n.address) }))
    .sort((x, y) => x.rank - y.rank);
}
// Last resort: ask the OS which local address it would use to reach the internet (sends no data).
function probe(port, cb) {
  try {
    const s = require('dgram').createSocket('udp4');
    s.on('error', () => { try { s.close(); } catch (e) {} cb(null); });
    s.connect(53, '1.1.1.1', () => {
      let a = null;
      try { a = s.address().address; } catch (e) {}
      try { s.close(); } catch (e) {}
      cb(a && usable(a) ? { name: 'wifi', address: a, url: `http://${a}:${port}/`, rank: rankOf(a) } : null);
    });
  } catch (e) { cb(null); }
}
// the address the site shows: the one set in Settings, else the first one detected
function siteAddress(port, saved) {
  const det = addresses(port);
  const ip = saved && /^\d+\.\d+\.\d+\.\d+$/.test(saved) ? saved : (det[0] && det[0].address) || '';
  return { ip, port, url: ip ? `http://${ip}:${port}` : '', detected: det.map(d => d.address), manual: !!(saved && ip === saved) };
}
module.exports = { siteAddress, addresses, probe, _fromIp: fromIp, _fromIfconfig: fromIfconfig };
