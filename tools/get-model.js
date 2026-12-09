#!/usr/bin/env node
// Download an on-device model for offline chat:  node tools/get-model.js [nano|mini]
const offline = require('../lib/offline');
const key = process.argv[2] || 'mini';
if (!offline.TIERS[key]) { console.error('Choose one of: ' + Object.keys(offline.TIERS).join(', ')); process.exit(1); }
if (offline.installed(offline.TIERS[key])) { console.log(key + ' is already installed.'); process.exit(0); }
console.log('Downloading ' + offline.TIERS[key].label + ' (~' + offline.TIERS[key].sizeMB + ' MB)…');
const job = offline.download(key, j => { process.stdout.write(`\r${j.file}  ${(j.done / 1048576).toFixed(1)} / ${(j.total / 1048576).toFixed(1)} MB   `); });
const t = setInterval(() => { const s = offline.status().find(x => x.key === key).job; if (s.state === 'done') { clearInterval(t); console.log('\nDone.'); } else if (s.state === 'error') { clearInterval(t); console.error('\nFailed: ' + s.error); process.exit(1); } }, 500);
