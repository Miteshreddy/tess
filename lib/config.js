'use strict';
// Central configuration. Everything can be overridden with environment variables.
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

// Server secret used to sign session cookies. Generated once and kept in data/.
let SECRET;
const secretFile = path.join(DATA_DIR, 'secret.key');
try { SECRET = fs.readFileSync(secretFile, 'utf8').trim(); } catch (e) {}
if (!SECRET || SECRET.length < 32) {
  SECRET = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, SECRET, { mode: 0o600 });
}

module.exports = {
  ROOT,
  DATA_DIR,
  UPLOAD_DIR: path.join(DATA_DIR, 'uploads'),
  MODEL_DIR: process.env.MODEL_DIR || path.join(DATA_DIR, 'models'),
  PORT: parseInt(process.env.PORT, 10) || 8000,
  SECRET,
  // Roll number shown top-right for every signed-in session.
  ROLL_NO: process.env.ROLL_NO || '24BD1A6658',
  DISPLAY_NAME: process.env.DISPLAY_NAME || 'JITESH YADAV KMIT',
  PORTAL_TTL: 12 * 3600,      // seconds the portal pass cookie lives
  SESSION_TTL: 12 * 3600,     // seconds a Titans login lives
  MAX_UPLOAD_MB: parseInt(process.env.MAX_UPLOAD_MB, 10) || 50,
  OLLAMA_HOST: (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
  LOCAL_OAI_HOST: (process.env.LOCAL_OAI_HOST || 'http://127.0.0.1:8080').replace(/\/+$/, ''),
  // Seed bcrypt hashes (passwords are never stored in plain text in this repository).
  // Local model on this device (llama.cpp). LOCAL_MODELS=0 turns it off.
  LOCAL_MODELS: process.env.LOCAL_MODELS !== '0',
  SEED_USERS: [
    { username: 'admin', role: 'admin', hash: '$2b$10$BU9jJ4gjVCN7rCXNJMIiBunhj3TWoaWgZnqm2JJQwmvmsPC4mLBMq' },
    { username: 'reds',  role: 'user',  hash: '$2b$10$z9MSDRlnbtqpF.Zpp/6fBeTjFtE.0tqgNWGlXD5qYFNDeUk6BBWSe' },
    { username: 'raj',   role: 'user',  hash: '$2b$10$z9MSDRlnbtqpF.Zpp/6fBeTjFtE.0tqgNWGlXD5qYFNDeUk6BBWSe' },
    { username: 'jai',   role: 'user',  hash: '$2b$10$z9MSDRlnbtqpF.Zpp/6fBeTjFtE.0tqgNWGlXD5qYFNDeUk6BBWSe' }
  ]
};
