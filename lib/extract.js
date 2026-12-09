'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const TEXT_EXT = new Set(['.txt', '.md', '.csv', '.json', '.js', '.ts', '.py', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.go', '.rs', '.rb', '.php',
  '.html', '.css', '.xml', '.yml', '.yaml', '.sql', '.sh', '.bat', '.ini', '.log', '.tex', '.kt', '.swift', '.r', '.m', '.ipynb']);

// Returns { text?, image? } for a stored file record.
async function readAttachment(f) {
  const fp = path.join(cfg.UPLOAD_DIR, f.stored);
  if (!fs.existsSync(fp)) return {};
  const ext = path.extname(f.name).toLowerCase();
  try {
    if (IMG[ext]) {
      if (fs.statSync(fp).size > 8 * 1024 * 1024) return { text: `[Image ${f.name} is too large to attach]` };
      return { image: `data:${IMG[ext]};base64,${fs.readFileSync(fp).toString('base64')}` };
    }
    if (ext === '.pdf') {
      let pdf; try { pdf = require('pdf-parse/lib/pdf-parse.js'); } catch (e) { return { text: `[PDF ${f.name}: text extraction not installed]` }; }
      const r = await pdf(fs.readFileSync(fp));
      return { text: (r.text || '').trim().slice(0, 60000) };
    }
    if (ext === '.docx') {
      let mam; try { mam = require('mammoth'); } catch (e) { return { text: `[DOCX ${f.name}: text extraction not installed]` }; }
      const r = await mam.extractRawText({ path: fp });
      return { text: (r.value || '').trim().slice(0, 60000) };
    }
    if (TEXT_EXT.has(ext) || !ext) {
      return { text: fs.readFileSync(fp, 'utf8').slice(0, 60000) };
    }
  } catch (e) {
    return { text: `[Could not read ${f.name}: ${e.message}]` };
  }
  return { text: `[Attached file ${f.name} (${f.size} bytes) – binary format not readable as text]` };
}

module.exports = { readAttachment };
