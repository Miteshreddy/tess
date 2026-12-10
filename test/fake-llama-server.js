#!/usr/bin/env node
'use strict';
// Stand-in for llama.cpp's `llama-server` used by the tests: same flags, /health and OpenAI-style endpoints.
const http = require('http');
const a = process.argv; const arg = (f, d) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : d; };
const port = Number(arg('--port', 8080)), alias = arg('-a', 'fake'), ctx = Number(arg('-c', 4096));
setTimeout(() => {
  http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"status":"ok"}'); }
      if (req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: alias }] })); }
      if (req.url === '/v1/chat/completions') {
        const j = JSON.parse(body || '{}'); const sys = (j.messages[0] || {}).content || ''; const last = j.messages.filter(m => m.role === 'user').pop();
        const reply = `<think>secret plan step one</think>Phone engine (${alias}, ctx ${ctx}) says: ${String(last.content).slice(0, 60)} | system starts: ${sys.slice(0, 24)}`;
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        const parts = reply.match(/.{1,8}/gs); let i = 0;
        const t = setInterval(() => { if (i < parts.length) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] }) + '\n\n'); else { res.write('data: [DONE]\n\n'); res.end(); clearInterval(t); } }, 10);
        res.on('close', () => clearInterval(t)); return;
      }
      res.writeHead(404); res.end();
    });
  }).listen(port, '127.0.0.1');
}, 600);
