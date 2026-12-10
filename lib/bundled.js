'use strict';
// Restores the components that ship inside the project folder (so a plain ZIP download works with
// no internet): the on-device model weights (stored as <100 MB parts) and the Transformers.js runtime
// (stored gzipped). Runs at every start-up and only does work when something is missing.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const cfg = require('./config');

const SRC = path.join(cfg.ROOT, 'bundled');

function restoreRuntime() {
  const gz = path.join(SRC, 'transformers.min.js.gz');
  const dest = path.join(cfg.ROOT, 'vendor', 'transformers.min.js');
  if (!fs.existsSync(gz) || (fs.existsSync(dest) && fs.statSync(dest).size > 500000)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', zlib.gunzipSync(fs.readFileSync(gz)));
  fs.renameSync(dest + '.part', dest);
  return true;
}

function walk(dir, out) {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

function restoreModels() {
  const root = path.join(SRC, 'models');
  const files = walk(root, []);
  const groups = {};
  let n = 0;
  for (const f of files) {
    const rel = path.relative(root, f);
    const m = rel.match(/^(.*)\.part(\d+)$/);
    if (m) { (groups[m[1]] = groups[m[1]] || []).push(f); continue; }
    const dest = path.join(cfg.MODEL_DIR, rel);
    if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(f, dest); n++; }
  }
  for (const [rel, parts] of Object.entries(groups)) {
    const dest = path.join(cfg.MODEL_DIR, rel);
    if (fs.existsSync(dest)) continue;
    parts.sort();
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const fd = fs.openSync(dest + '.tmp', 'w');
    try { for (const p of parts) fs.writeSync(fd, fs.readFileSync(p)); } finally { fs.closeSync(fd); }
    fs.renameSync(dest + '.tmp', dest); n++;
  }
  return n;
}

function restore() {
  try {
    const a = restoreRuntime();
    const b = restoreModels();
    if (a || b) console.log('  Offline AI: unpacked the bundled on-device model' + (a ? ' and runtime' : ''));
  } catch (e) { console.warn('  Offline AI: could not unpack bundled files – ' + e.message); }
}
module.exports = { restore };
