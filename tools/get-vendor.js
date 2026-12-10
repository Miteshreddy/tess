#!/usr/bin/env node
// Fetches the on-device-model runtime (Transformers.js) into ./vendor. Needs internet once.
// (Kept out of git because GitHub's secret scanner false-positives on the minified bundle.)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'vendor');
const FILES = [['transformers.min.js', 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js', 500000]];
async function main() {
  try { require('../lib/bundled').restore(); } catch (e) {}
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, url, min] of FILES) {
    const dest = path.join(dir, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > min) continue;
    process.stdout.write('Downloading ' + name + ' … ');
    const r = await fetch(url, { redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < min) throw new Error('download looks truncated');
    fs.writeFileSync(dest + '.part', buf); fs.renameSync(dest + '.part', dest);
    console.log((buf.length / 1024).toFixed(0) + ' KB');
  }
}
if (require.main === module) main().catch(e => { console.error('\nCould not fetch vendor files: ' + e.message + '\nOn-device chat stays disabled until you run:  node tools/get-vendor.js'); process.exit(0); });
module.exports = { main, dir };
