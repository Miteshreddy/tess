#!/usr/bin/env node
// Download an on-device model for offline chat:  node tools/get-model.js [nano|mini|coder|coderpro] [q4|q4f16]
const offline = require('../lib/offline');
const key = process.argv[2] || 'mini';
const t = offline.TIERS[key];
if (!t) { console.error('Choose one of: ' + Object.keys(offline.TIERS).join(', ')); process.exit(1); }
const dtype = process.argv[3] || offline.defaultDtype(t);
if (!t.dtypes[dtype]) { console.error('This model has: ' + Object.keys(t.dtypes).join(', ')); process.exit(1); }
if (offline.installed(t, dtype)) { console.log(key + ' (' + dtype + ') is already installed.'); process.exit(0); }
console.log('Downloading ' + t.label + ' [' + dtype + '] (~' + t.dtypes[dtype].sizeMB + ' MB)…');
offline.download(key, j => { process.stdout.write(`\r${j.file}  ${(j.done / 1048576).toFixed(1)} / ${(j.total / 1048576).toFixed(1)} MB   `); }, dtype);
const jk = () => offline.status().find(x => x.key === key).dtypes[dtype].job;
const timer = setInterval(() => { const s = jk(); if (s.state === 'done') { clearInterval(timer); console.log('\nDone.'); } else if (s.state === 'error') { clearInterval(timer); console.error('\nFailed: ' + s.error); process.exit(1); } }, 500);
