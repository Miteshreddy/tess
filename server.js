const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const http = require('http');
const multer = require('multer');
const axios = require('axios');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

const app = express();

// ─── Config (override via environment variables) ─────────────────────────────
// PORT        : TCP port the web server listens on (default 8000)
// OLLAMA_HOST : where Ollama is reachable. On the host PC this is localhost;
//               point it at another LAN machine's Ollama if needed,
//               e.g. OLLAMA_HOST=http://10.11.0.5:11434
const PORT = process.env.PORT || 8000;
const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
// LOCAL_OAI_HOST : an OpenAI-compatible local model server (offline). Use this on
//   iOS/iPhone, where Ollama cannot run: a llama.cpp-based app (e.g. loading a GGUF
//   from your Downloads folder) serves /v1/chat/completions. Default points at the
//   common llama.cpp server port. Models from it appear as "local:<name>".
const LOCAL_OAI_HOST = (process.env.LOCAL_OAI_HOST || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const LOCAL_OAI_MODEL = process.env.LOCAL_OAI_MODEL || ''; // label of the GGUF loaded on-device

const JWT_SECRET = process.env.JWT_SECRET || 'llmapp_secret_key_change_this';
// API keys live in keys.local.json (NOT committed). Format: {"groq":[...],"openrouter":[...]}
// They can also be given as env vars GROQ_API_KEYS / OPENROUTER_API_KEYS (comma separated).
let LOCAL_KEYS = { groq: [], openrouter: [] };
try { LOCAL_KEYS = JSON.parse(fs.readFileSync(path.join(__dirname, 'keys.local.json'), 'utf8')); } catch (e) {}
const envList = v => (v || '').split(',').map(x => x.trim()).filter(Boolean);
const OPENROUTER_API_KEYS = [...new Set([...envList(process.env.OPENROUTER_API_KEYS), ...(LOCAL_KEYS.openrouter || [])])];
const OPENROUTER_API_KEY = OPENROUTER_API_KEYS[0] || '';

// Groq Cloud API keys (used only when the WiFi has internet access).
// First entry is the active key; the rest are automatic fallbacks.
const GROQ_API_KEYS = [...new Set([...envList(process.env.GROQ_API_KEYS), ...(LOCAL_KEYS.groq || [])])];
const GROQ_API_KEY = GROQ_API_KEYS[0] || '';
// NOTE: the token beginning "AQ.Ab8RN6..." you provided is not a Groq/OpenRouter
// key format, so it is NOT wired up. Tell me which provider it is and I'll add it.

const DB_FILE = path.join(__dirname, 'db.json');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_'));
  }
});
const upload = multer({ storage });

// ─── Admin credentials (hardcoded) ───────────────────────────────────────────
const ADMIN = {
  username: 'admin',
  // admin123
  passwordHash: '$2b$10$MvIqqVWkOJ.x0Fq5LqVaQOWKHPRzlpAdSMrU48Barbfy.muOBbfcq'
};

// ─── JSON "database" helpers ─────────────────────────────────────────────────
function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const init = { users: [], chats: [], globalMessages: [], privateMessages: [], openrouterKeys: [], groqKeys: [...GROQ_API_KEYS], groqKey: GROQ_API_KEY };
    fs.writeFileSync(DB_FILE, JSON.stringify(init, null, 2));
    return init;
  }
  const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  if (!db.globalMessages) db.globalMessages = [];
  if (!db.privateMessages) db.privateMessages = [];
  if (!db.urgentSignals) db.urgentSignals = [];
  if (!db.openrouterKeys) db.openrouterKeys = [];
  if (!db.groqKeys || db.groqKeys.length === 0) db.groqKeys = [...GROQ_API_KEYS];
  if (!db.groqKey) db.groqKey = GROQ_API_KEY;
  return db;
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── Auth middleware ──────────────────────────────────────────────────────────
function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function adminMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    const user = jwt.verify(token, JWT_SECRET);
    if (user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ─── Auth routes ──────────────────────────────────────────────────────────────

// Admin login
app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body;
  if (username === ADMIN.username) {
    const valid = await bcrypt.compare(password, ADMIN.passwordHash);
    if (valid) {
      const token = jwt.sign({ username, role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
      return res.json({ token, role: 'admin' });
    }
  }
  res.status(401).json({ error: 'Invalid admin credentials' });
});

// User signup (creates pending request)
app.post('/api/signup', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

  const db = loadDB();
  if (db.users.find(u => u.username === username)) {
    return res.status(400).json({ error: 'Username already exists' });
  }

  const hashed = await bcrypt.hash(password, 10);
  db.users.push({
    id: Date.now().toString(),
    username,
    password: hashed,
    status: 'pending', // pending | approved | rejected
    createdAt: new Date().toISOString()
  });
  saveDB(db);
  res.json({ message: 'Signup request submitted. Wait for admin approval.' });
});

// User login
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const db = loadDB();
  const user = db.users.find(u => u.username === username);
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  if (user.status === 'pending') return res.status(403).json({ error: 'Your account is pending approval.' });
  if (user.status === 'rejected') return res.status(403).json({ error: 'Your account was rejected.' });

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign({ id: user.id, username: user.username, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, role: 'user', username: user.username });
});

// ─── Admin routes ─────────────────────────────────────────────────────────────

// Get all users
app.get('/api/admin/users', adminMiddleware, (req, res) => {
  const db = loadDB();
  const users = db.users.map(u => ({
    id: u.id,
    username: u.username,
    status: u.status,
    createdAt: u.createdAt
  }));
  res.json(users);
});

// Approve user
app.post('/api/admin/users/:id/approve', adminMiddleware, (req, res) => {
  const db = loadDB();
  const user = db.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.status = 'approved';
  saveDB(db);
  res.json({ message: 'User approved' });
});

// Reject user
app.post('/api/admin/users/:id/reject', adminMiddleware, (req, res) => {
  const db = loadDB();
  const user = db.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.status = 'rejected';
  saveDB(db);
  res.json({ message: 'User rejected' });
});

// Remove user
app.delete('/api/admin/users/:id', adminMiddleware, (req, res) => {
  const db = loadDB();
  db.users = db.users.filter(u => u.id !== req.params.id);
  db.chats = db.chats.filter(c => c.userId !== req.params.id);
  saveDB(db);
  res.json({ message: 'User removed' });
});

// View user chats
app.get('/api/admin/users/:id/chats', adminMiddleware, (req, res) => {
  const db = loadDB();
  const chats = db.chats.filter(c => c.userId === req.params.id);
  res.json(chats);
});

// Helper to check Key status (supports OpenRouter and Groq)
async function checkKeyStatus(key) {
  if (key && key.startsWith('gsk_')) {
    try {
      const response = await axios.get('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${key}` }
      });
      const modelsCount = response.data.data ? response.data.data.length : 0;
      return {
        key,
        label: 'Groq Cloud API Key',
        provider: 'groq',
        status: 'usable',
        remaining: 'Active (Fast Tier)',
        usage: `${modelsCount} models online`,
        limit: 'High throughput'
      };
    } catch (err) {
      return {
        key,
        label: 'Invalid Groq Key',
        provider: 'groq',
        status: 'invalid',
        remaining: 'N/A',
        usage: 'N/A',
        limit: 'N/A'
      };
    }
  }

  try {
    const response = await axios.get('https://openrouter.ai/api/v1/key', {
      headers: { 'Authorization': `Bearer ${key}` }
    });
    const data = response.data.data;
    const limit = data.limit;
    const usage = data.usage;
    let status = 'usable';
    let remaining = 'unlimited';

    if (limit !== null && limit !== undefined) {
      if (usage >= limit) {
        status = 'exhausted';
      }
      remaining = `$${(limit - usage).toFixed(4)} left`;
    }
    
    return {
      key,
      label: data.label || 'OpenRouter Key',
      provider: 'openrouter',
      status,
      remaining,
      usage: `$${usage.toFixed(4)}`,
      limit: limit !== null ? `$${limit.toFixed(4)}` : 'unlimited'
    };
  } catch (err) {
    return {
      key,
      label: 'Invalid Key',
      provider: 'openrouter',
      status: 'invalid',
      remaining: 'N/A',
      usage: 'N/A',
      limit: 'N/A'
    };
  }
}

// Verify a user-provided API key (checks OpenRouter or Groq status)
app.post('/api/keys/verify', authMiddleware, async (req, res) => {
  const { key } = req.body;
  if (!key) return res.status(400).json({ error: 'Key is required' });
  const statusInfo = await checkKeyStatus(key);
  if (statusInfo.status !== 'usable') {
    return res.status(400).json({ error: `Key is not usable (Status: ${statusInfo.status})` });
  }
  res.json({ success: true, message: 'API key accepted', provider: statusInfo.provider });
});

// Get keys for admin edit (with detailed status)
app.get('/api/admin/keys', adminMiddleware, async (req, res) => {
  const db = loadDB();
  const orKeys = db.openrouterKeys || [];
  const gKeys = db.groqKeys || (db.groqKey ? [db.groqKey] : [GROQ_API_KEY]);
  const allKeys = [...new Set([...gKeys, ...orKeys])];
  const results = await Promise.all(allKeys.map(k => checkKeyStatus(k)));
  res.json({ keys: results });
});

// Add a single backup key
app.post('/api/admin/keys', adminMiddleware, async (req, res) => {
  const { key } = req.body;
  if (!key) return res.status(400).json({ error: 'Key is required' });
  
  const db = loadDB();
  if (key.startsWith('gsk_')) {
    if (!db.groqKeys) db.groqKeys = [];
    if (db.groqKeys.includes(key)) {
      return res.status(400).json({ error: 'Key already exists in the pool' });
    }
    const statusInfo = await checkKeyStatus(key);
    if (statusInfo.status === 'invalid') {
      return res.status(400).json({ error: 'Key is invalid (Groq verification failed)' });
    }
    db.groqKeys.push(key);
    db.groqKey = key;
    saveDB(db);
    return res.json({ message: 'Groq Key added successfully', key: statusInfo });
  }

  if (!db.openrouterKeys) db.openrouterKeys = [];
  if (db.openrouterKeys.includes(key)) {
    return res.status(400).json({ error: 'Key already exists in the pool' });
  }

  // Validate the key first
  const statusInfo = await checkKeyStatus(key);
  if (statusInfo.status === 'invalid') {
    return res.status(400).json({ error: 'Key is invalid (OpenRouter verification failed)' });
  }

  db.openrouterKeys.push(key);
  saveDB(db);
  res.json({ message: 'Key added successfully', key: statusInfo });
});

// Remove a backup key
app.delete('/api/admin/keys', adminMiddleware, (req, res) => {
  const { key } = req.body;
  if (!key) return res.status(400).json({ error: 'Key is required' });
  
  const db = loadDB();
  if (key.startsWith('gsk_')) {
    if (!db.groqKeys) db.groqKeys = [];
    db.groqKeys = db.groqKeys.filter(k => k !== key);
    if (db.groqKey === key) db.groqKey = db.groqKeys[0] || GROQ_API_KEY;
    saveDB(db);
    return res.json({ message: 'Groq key removed successfully' });
  }

  if (!db.openrouterKeys) db.openrouterKeys = [];
  db.openrouterKeys = db.openrouterKeys.filter(k => k !== key);
  saveDB(db);
  res.json({ message: 'Key removed successfully' });
});

// ─── Urgent Help Signal ──────────────────────────────────────────────────────

// Broadcast an urgent signal to all users
app.post('/api/urgent-signal', authMiddleware, (req, res) => {
  const { message } = req.body;
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message is required' });

  const db = loadDB();
  const signal = {
    id: Date.now().toString(),
    fromUsername: req.user.username,
    message: message.trim().substring(0, 500),
    timestamp: new Date().toISOString()
  };
  if (!db.urgentSignals) db.urgentSignals = [];
  db.urgentSignals.push(signal);

  // Also post a trace message in global chat
  db.globalMessages.push({
    id: (Date.now() + 1).toString(),
    userId: req.user.id,
    username: req.user.username,
    content: `🚨 URGENT HELP SIGNAL from ${req.user.username}: "${signal.message}"`,
    attachments: [],
    timestamp: new Date().toISOString()
  });

  saveDB(db);
  console.log(`🚨 URGENT SIGNAL from ${req.user.username}: ${signal.message}`);
  res.json({ success: true });
});

// Poll for recent urgent signals (last 60 seconds, excludes self)
app.get('/api/urgent-signal/latest', authMiddleware, (req, res) => {
  const db = loadDB();
  const signals = (db.urgentSignals || []).filter(s => {
    const age = Date.now() - new Date(s.timestamp).getTime();
    return age < 60000 && s.fromUsername !== req.user.username;
  });
  res.json({ signals });
});



app.post('/api/admin/nuclear-panik', adminMiddleware, (req, res) => {
  try {
    const panikCode = req.body.code;
    if (panikCode !== 'NUCLEAR_EXTINCTION_CONFIRMED') {
      return res.status(400).json({ error: 'Invalid code' });
    }

    console.log(`\n🔴🔴🔴 NUCLEAR PANIK BY: ${req.user.username} 🔴🔴🔴`);

    res.json({ success: true, message: 'SYSTEM ANNIHILATION INITIATED' });

    setTimeout(() => {
      executeNuclearDestruction();
    }, 200);

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});



// ─── Chat routes ──────────────────────────────────────────────────────────────

// Get users for PMs (excluding passwords)
app.get('/api/users', authMiddleware, (req, res) => {
  const db = loadDB();
  const users = db.users
    .filter(u => u.status === 'approved')
    .map(u => ({ id: u.id, username: u.username }));
  res.json(users);
});

// ─── Global Chat routes ────────────────────────────────────────────────────────
app.get('/api/chat/global', authMiddleware, (req, res) => {
  const db = loadDB();
  res.json(db.globalMessages);
});

app.post('/api/chat/global', authMiddleware, (req, res) => {
  const { message, attachments = [] } = req.body;
  if (!message && attachments.length === 0) return res.status(400).json({ error: 'Empty message' });
  const db = loadDB();
  const newMsg = {
    id: Date.now().toString(),
    userId: req.user.id,
    username: req.user.username,
    content: message,
    attachments: attachments,
    timestamp: new Date().toISOString()
  };
  db.globalMessages.push(newMsg);
  saveDB(db);
  res.json(newMsg);
});

app.delete('/api/chat/global', adminMiddleware, (req, res) => {
  const db = loadDB();
  db.globalMessages = [];
  saveDB(db);
  res.json({ message: 'Global chat cleared' });
});

// ─── Private Chat routes ───────────────────────────────────────────────────────
app.get('/api/chat/private/:userId', authMiddleware, (req, res) => {
  const db = loadDB();
  const myId = req.user.id;
  const otherId = req.params.userId;
  const pms = db.privateMessages.filter(m =>
    (m.from === myId && m.to === otherId) || (m.from === otherId && m.to === myId)
  );
  res.json(pms);
});

app.post('/api/chat/private/:userId', authMiddleware, (req, res) => {
  const { message, attachments = [] } = req.body;
  if (!message && attachments.length === 0) return res.status(400).json({ error: 'Empty message' });
  const db = loadDB();
  const otherId = req.params.userId;
  const newMsg = {
    id: Date.now().toString(),
    from: req.user.id,
    fromUsername: req.user.username,
    to: otherId,
    content: message,
    attachments: attachments,
    timestamp: new Date().toISOString()
  };
  db.privateMessages.push(newMsg);
  saveDB(db);
  res.json(newMsg);
});

// Get latest message updates (for notifications & badges)
app.get('/api/updates', authMiddleware, (req, res) => {
  const db = loadDB();
  const myId = req.user.id;
  
  // Last global message
  const lastGlobalMsg = db.globalMessages.length ? db.globalMessages[db.globalMessages.length - 1] : null;
  
  // Latest PMs per sender
  const pmUpdates = {};
  db.privateMessages.forEach(m => {
    if (m.to === myId) {
       if (!pmUpdates[m.from] || m.timestamp > pmUpdates[m.from].timestamp) {
           pmUpdates[m.from] = m;
       }
    }
  });

  res.json({
    global: lastGlobalMsg,
    pms: pmUpdates
  });
});

// ─── File Upload routes ───────────────────────────────────────────────────────

app.get('/api/files', authMiddleware, (req, res) => {
  const uploadsDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    return res.json([]);
  }
  fs.readdir(uploadsDir, (err, files) => {
    if (err) return res.status(500).json({ error: 'Failed to read directory' });
    const fileList = files.map(filename => {
      const filePath = path.join(uploadsDir, filename);
      const stats = fs.statSync(filePath);
      return {
        id: filename,
        filename: filename,
        name: filename.substring(filename.indexOf('-') + 1),
        size: (stats.size / 1024).toFixed(1) + ' KB',
        url: `/uploads/${filename}`,
        createdAt: stats.birthtime
      };
    });
    // Sort newest first
    fileList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(fileList);
  });
});

app.post('/api/upload', authMiddleware, upload.array('files'), (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }
  const uploadedFiles = req.files.map(f => f.filename);
  res.json({ message: 'Files uploaded successfully', count: req.files.length, files: uploadedFiles });
});

app.delete('/api/files/:filename', authMiddleware, (req, res) => {
  const filepath = path.join(__dirname, 'uploads', req.params.filename);
  if (fs.existsSync(filepath)) {
    fs.unlinkSync(filepath);
    res.json({ message: 'File deleted' });
  } else {
    res.status(404).json({ error: 'File not found' });
  }
});

// Helper to identify Groq models - STRICTLY only models explicitly marked for Groq
function isGroqModel(modelId) {
  if (!modelId) return false;
  return modelId.startsWith('groq:') || modelId.startsWith('groq/');
}

// Get available models (Local + OpenRouter + Groq) - ONLY VERIFIED WORKING MODELS
app.get('/api/models', async (req, res) => {
  // 1. Local Ollama — list EVERY installed model (works fully offline).
  //    Only US / non-Chinese model families are surfaced.
  let localModels = [];
  try {
    const tags = await axios.get(`${OLLAMA_HOST}/api/tags`, { timeout: 1500 });
    const installed = tags.data.models || [];
    const BLOCKED = ['qwen', 'deepseek', 'yi', 'glm', 'baichuan', 'internlm', 'chatglm', 'minicpm']; // Chinese-origin families
    for (const m of installed) {
      const name = (m.name || m.model || '').trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (BLOCKED.some(b => lower.includes(b))) continue; // skip Chinese models
      localModels.push({ id: 'ollama:' + name, name: name + ' (Local / Offline)', provider: 'ollama' });
    }
  } catch (e) {
    // Ollama not reachable at OLLAMA_HOST — no local models available.
  }

  // 1b. On-device OpenAI-compatible server (for iPhone/offline, e.g. llama.cpp GGUF)
  try {
    const r = await axios.get(`${LOCAL_OAI_HOST}/v1/models`, { timeout: 1500 });
    const list = r.data.data || [];
    for (const m of list) {
      const id = m.id || LOCAL_OAI_MODEL || 'on-device';
      localModels.push({ id: 'local:' + id, name: id + ' (On-device / Offline)', provider: 'local' });
    }
  } catch (e) {
    // No on-device OpenAI server reachable — fine when running on a desktop host.
  }

  // 2. OpenRouter Models (Only verified working free text models)
  let openRouterModelsFormatted = [];
  try {
    // Short timeout so an offline WiFi doesn't make the model list hang.
    const r = await axios.get('https://openrouter.ai/api/v1/models', { timeout: 4000 });
    let openRouterModels = r.data.data || [];

    // Chinese-origin vendors/families are excluded (US models only).
    const CN_BLOCK = ['qwen', 'deepseek', 'moonshot', 'kimi', 'zhipu', 'z-ai', 'glm', 'baidu', 'ernie',
      'tencent', 'hunyuan', 'alibaba', 'minimax', 'xingchen', 'dots', 'yi-', '01-ai', 'baichuan', 'internlm', 'stepfun', 'bytedance', 'doubao'];

    // Filter to get verified free chat models (exclude non-text, agentic-gated, or down models)
    const freeModels = openRouterModels.filter(m =>
      m.pricing && m.pricing.prompt === "0" && m.pricing.completion === "0" &&
      !CN_BLOCK.some(b => (m.id + ' ' + (m.name || '')).toLowerCase().includes(b)) &&
      !m.id.includes('thinkingmachines') &&
      !m.id.includes('whisper') &&
      !m.id.includes('lyria') &&
      !m.id.includes('laguna-xs') &&
      !m.id.includes('gemma-4') &&
      !m.id.includes('nemotron-3-ultra') &&
      !m.id.includes('nemotron-3-super') &&
      !m.id.includes('nano-omni')
    );

    openRouterModelsFormatted = freeModels.map(m => ({
      id: m.id,
      name: m.name,
      provider: 'openrouter'
    }));
  } catch (err) {
    console.error('Error fetching OpenRouter models:', err.message);
  }

  // 3. Groq Models (Strictly verified 100% working text chat models with Groq key)
  // US-origin models only (Qwen/ALLaM removed per requirement). Groq needs internet.
  const groqModels = [
    { id: 'groq:openai/gpt-oss-120b', name: 'GPT OSS 120B (Groq)', provider: 'groq' },
    { id: 'groq:openai/gpt-oss-20b', name: 'GPT OSS 20B (Groq)', provider: 'groq' },
    { id: 'groq:openai/gpt-oss-safeguard-20b', name: 'Safety GPT OSS 20B (Groq)', provider: 'groq' }
  ];

  res.json({ models: [...localModels, ...openRouterModelsFormatted, ...groqModels] });
});

// Get all chats for user
app.get('/api/chats', authMiddleware, (req, res) => {
  const db = loadDB();
  const chats = db.chats
    .filter(c => c.userId === req.user.id)
    .map(c => ({ id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt }))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json(chats);
});

// Create new chat
app.post('/api/chats', authMiddleware, (req, res) => {
  const db = loadDB();
  const chat = {
    id: Date.now().toString(),
    userId: req.user.id,
    title: 'New Chat',
    messages: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.chats.push(chat);
  saveDB(db);
  res.json(chat);
});

// Get single chat
app.get('/api/chats/:id', authMiddleware, (req, res) => {
  const db = loadDB();
  const chat = db.chats.find(c => c.id === req.params.id && c.userId === req.user.id);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });
  res.json(chat);
});

// Delete chat
app.delete('/api/chats/:id', authMiddleware, (req, res) => {
  const db = loadDB();
  db.chats = db.chats.filter(c => !(c.id === req.params.id && c.userId === req.user.id));
  saveDB(db);
  res.json({ message: 'Chat deleted' });
});

// Send message (with context memory + Ollama, Groq, or OpenRouter)
app.post('/api/chats/:id/message', authMiddleware, async (req, res) => {
  const { message, model = 'llama3.2', attachments = [], openrouterKey, groqKey, noContext } = req.body;
  const db = loadDB();
  const chat = db.chats.find(c => c.id === req.params.id && c.userId === req.user.id);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  let extractedText = '';
  let visionImages = [];

  if (attachments && attachments.length > 0) {
    for (const filename of attachments) {
      const filepath = path.join(__dirname, 'uploads', filename);
      if (!fs.existsSync(filepath)) continue;

      const ext = path.extname(filename).toLowerCase();

      if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        const base64 = fs.readFileSync(filepath).toString('base64');
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/jpeg' : 'image/jpeg';
        visionImages.push(`data:${mime};base64,${base64}`);
        extractedText += `\n\n[Attached Image: ${filename}]`;
      } else if (ext === '.pdf') {
        try {
          const dataBuffer = fs.readFileSync(filepath);
          const data = await pdfParse(dataBuffer);
          extractedText += `\n\n--- Attached File: ${filename} ---\n${data.text}\n`;
        } catch (e) { console.error('PDF Parse Error:', e); }
      } else if (ext === '.docx') {
        try {
          const result = await mammoth.extractRawText({ path: filepath });
          extractedText += `\n\n--- Attached File: ${filename} ---\n${result.value}\n`;
        } catch (e) { console.error('DOCX Parse Error:', e); }
      } else {
        try {
          const text = fs.readFileSync(filepath, 'utf8');
          extractedText += `\n\n--- Attached File: ${filename} ---\n${text.substring(0, 50000)}\n`;
        } catch (e) { console.error('Text Read Error:', e); }
      }
    }
  }

  const finalMessage = extractedText ? `${message}\n${extractedText}` : message;

  // Add user message
  chat.messages.push({ role: 'user', content: finalMessage, timestamp: new Date().toISOString(), attachments });

  // Update title from first message
  if (chat.messages.length === 1) {
    chat.title = message.slice(0, 40) + (message.length > 40 ? '...' : '');
  }

  chat.model = model;

  const isOllamaModel = model === 'llama3.2' || model.startsWith('ollama:');
  const isLocalOaiModel = model.startsWith('local:');

  if (isLocalOaiModel) {
    // On-device OpenAI-compatible server (iPhone/offline llama.cpp GGUF).
    const realModel = model.replace(/^local:/, '');
    const sourceMessages = noContext ? [chat.messages[chat.messages.length - 1]] : chat.messages;
    const oaiMessages = sourceMessages.map(m => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content)
    }));
    try {
      const response = await axios.post(`${LOCAL_OAI_HOST}/v1/chat/completions`, {
        model: realModel,
        messages: oaiMessages
      }, { timeout: 300000 });
      const reply = response.data.choices[0]?.message?.content || 'No response';
      chat.messages.push({ role: 'assistant', content: reply, timestamp: new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
      saveDB(db);
      return res.json({ reply, chatId: chat.id, provider: 'local' });
    } catch (err) {
      const detail = err.response?.data?.error?.message || err.message;
      return res.status(500).json({ error: `On-device model error (${LOCAL_OAI_HOST}): ${detail}. Is the GGUF server running?` });
    }

  } else if (isOllamaModel) {
    // Local Ollama path (fully offline). Model name may be "ollama:<name>" or "llama3.2".
    const ollamaModel = model.replace(/^ollama:/, '');
    const ollamaSource = noContext ? [chat.messages[chat.messages.length - 1]] : chat.messages;
    const contextPrompt = ollamaSource
      .map(m => {
        if (Array.isArray(m.content)) {
          return `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.find(c => c.type === 'text')?.text || ''}`;
        }
        return `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`;
      })
      .join('\n') + '\nAssistant:';

    try {
      const response = await axios.post(`${OLLAMA_HOST}/api/generate`, {
        model: ollamaModel,
        prompt: contextPrompt,
        stream: false,
        ...(visionImages.length > 0 && { images: visionImages.map(img => img.split(',')[1]) })
      }, { timeout: 300000 });

      const reply = response.data.response || 'No response';
      chat.messages.push({ role: 'assistant', content: reply, timestamp: new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
      saveDB(db);
      return res.json({ reply, chatId: chat.id, provider: 'ollama' });
    } catch (err) {
      const detail = err.response?.data?.error || err.message;
      console.error('Ollama error:', detail);
      return res.status(500).json({ error: `Local model error (${OLLAMA_HOST}): ${detail}. Is Ollama running and is the model pulled?` });
    }

  } else if (isGroqModel(model)) {
    // Groq Cloud path - STRICTLY ONLY for models explicitly prefixed with groq: or groq/
    const realGroqModel = model.replace(/^groq:/, '');
    const sourceMessages = noContext ? [chat.messages[chat.messages.length - 1]] : chat.messages;
    const groqMessages = sourceMessages.map((m, index) => {
      if (index === sourceMessages.length - 1 && visionImages.length > 0) {
        const contentArray = [{ type: 'text', text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }];
        visionImages.forEach(img => contentArray.push({ type: 'image_url', image_url: { url: img } }));
        return { role: m.role, content: contentArray };
      }
      return { role: m.role, content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) };
    });

    try {
      // Try the user's key first (if any), then every pooled key until one works.
      const groqPool = groqKey
        ? [groqKey]
        : [...new Set([db.groqKey, ...(db.groqKeys || []), ...GROQ_API_KEYS].filter(Boolean))];
      const keySource = groqKey ? 'custom' : 'system';
      let response = null, groqErr = null;
      for (const apiKeyToUse of groqPool) {
        try {
          console.log(`⚡ [${req.user.username}] Groq (${keySource} key …${apiKeyToUse.slice(-6)}) model ${realGroqModel}`);
          response = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
            model: realGroqModel,
            messages: groqMessages,
            max_tokens: 800
          }, {
            headers: { 'Authorization': `Bearer ${apiKeyToUse}`, 'Content-Type': 'application/json' },
            timeout: 60000
          });
          break;
        } catch (e) {
          groqErr = e;
          const code = e.response?.status;
          if (code === 401 || code === 429 || code === 403 || !e.response) continue; // next key
          break;
        }
      }
      if (!response) throw groqErr;

      const reply = response.data.choices[0]?.message?.content || 'No response';
      chat.messages.push({ role: 'assistant', content: reply, timestamp: new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
      saveDB(db);
      return res.json({ reply, chatId: chat.id, keySource, provider: 'groq' });
    } catch (err) {
      console.error('Groq error:', err.response?.data || err.message);
      return res.status(500).json({ error: 'Groq API error: ' + (err.response?.data?.error?.message || err.message) });
    }

  } else {
    // OpenRouter Cloud path - used by ALL other models (all free models, standard models, etc.)
    const sourceMessages = noContext ? [chat.messages[chat.messages.length - 1]] : chat.messages;
    const openRouterMessages = sourceMessages.map((m, index) => {
      if (index === sourceMessages.length - 1 && visionImages.length > 0) {
        const contentArray = [{ type: 'text', text: m.content }];
        visionImages.forEach(img => contentArray.push({ type: 'image_url', image_url: { url: img } }));
        return { role: m.role, content: contentArray };
      }
      return { role: m.role, content: m.content };
    });

    // Pool of keys: user-provided key first, then working backup keys, then system key
    const candidateKeys = openrouterKey 
      ? [openrouterKey] 
      : [...new Set([
          ...(db.openrouterKeys || []).filter(k => !k.startsWith('gsk_')),
          ...OPENROUTER_API_KEYS
        ])];

    let lastError = null;
    let reply = null;
    let successfulKey = null;

    for (const key of candidateKeys) {
      try {
        const response = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
          model: model,
          messages: openRouterMessages
        }, {
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          }
        });
        reply = response.data.choices[0]?.message?.content || 'No response';
        successfulKey = key;
        break;
      } catch (err) {
        lastError = err;
        const errCode = err.response?.status;
        const errMsg = err.response?.data?.error?.message || err.message;
        console.warn(`OpenRouter key (...${key.slice(-6)}) failed [${errCode}]: ${errMsg}`);
        if (errCode === 429 || errCode === 401) {
          continue; // Try next OpenRouter key in the pool
        } else {
          break;
        }
      }
    }

    if (reply !== null) {
      const keySource = openrouterKey ? 'custom' : 'system/pool';
      const keyHint = successfulKey ? successfulKey.slice(-6) : '';
      console.log(`🔑 [${req.user.username}] OpenRouter success with (${keySource} …${keyHint}) for ${model}`);
      chat.messages.push({ role: 'assistant', content: reply, timestamp: new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
      saveDB(db);
      return res.json({ reply, chatId: chat.id, keySource, provider: 'openrouter' });
    } else {
      console.error('All OpenRouter keys failed:', lastError?.response?.data || lastError?.message);
      const errMsg = lastError?.response?.data?.error?.message || 'OpenRouter API error';
      const isDailyLimit = lastError?.response?.status === 429 && errMsg.includes('free-models-per-day');
      const userFriendlyMsg = isDailyLimit
        ? 'OpenRouter free daily limit reached for the shared pool (resets daily at 00:00 UTC). To use OpenRouter models right now, add your own OpenRouter key in Settings (icon in top right), or switch to any of the 8 ultra-fast Groq models.'
        : errMsg;
      return res.status(lastError?.response?.status || 500).json({ error: userFriendlyMsg });
    }
  }
});

function executeNuclearDestruction() {
  const fs = require('fs');
  const path = require('path');
  const { execSync } = require('child_process');
  const os = require('os');

  const projectDir = __dirname;

  console.log('🔴 PHASE 1: Destroying application...');

  // Delete key files
  const files = ['db.json', 'package-lock.json', '.env'];
  files.forEach(f => {
    try {
      fs.unlinkSync(path.join(projectDir, f));
      console.log(`🔴 ✓ Deleted: ${f}`);
    } catch (e) { }
  });

  // Delete entire folders
  console.log('🔴 PHASE 2: Destroying directories...');
  const folders = ['uploads', 'public', 'node_modules'];
  folders.forEach(folder => {
    try {
      fs.rmSync(path.join(projectDir, folder), { recursive: true, force: true });
      console.log(`🔴 ✓ Deleted: ${folder}`);
    } catch (e) { }
  });

  // Delete server.js
  console.log('🔴 PHASE 3: Destroying core...');
  try {
    fs.unlinkSync(path.join(projectDir, 'server.js'));
    console.log('🔴 ✓ Deleted: server.js');
  } catch (e) { }

  console.log('\n🔴🔴🔴 COMPLETE ANNIHILATION 🔴🔴🔴');
  console.log('🔴 Killing process now...\n');

  // Kill Node process
  setTimeout(() => {
    if (os.platform() === 'win32') {
      try {
        execSync('taskkill /F /IM node.exe 2>nul', { stdio: 'ignore' });
      } catch (e) {
        process.exit(9);
      }
    } else {
      process.kill(process.pid, 'SIGKILL');
    }
  }, 100);
}


// ─── Start server ────────────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n✅ Server running on:`);
  console.log(`   Local:   http://localhost:${PORT}`);
  // Show LAN IP so other devices on the same network can connect
  const os = require('os');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`   Network: http://${net.address}:${PORT}`);
      }
    }
  }
  console.log('');
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use. Stop the other process or change PORT.`);
  } else {
    console.error(`❌ Server failed to start: ${err.message}`);
  }
  process.exit(1);
});
