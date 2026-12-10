'use strict';
// Addresses other devices on the same network can use to reach this server.
const os = require('os');
function addresses(port) {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) for (const n of nets[name] || []) {
    if (n.family !== 'IPv4' || n.internal) continue;
    const a = n.address;
    if (a.startsWith('169.254.')) continue; // link-local, not routable
    const rank = /^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3;
    out.push({ name, address: a, url: `http://${a}:${port}/`, rank });
  }
  return out.sort((x, y) => x.rank - y.rank);
}
module.exports = { addresses };
