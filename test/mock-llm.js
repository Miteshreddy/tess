'use strict';
// Tiny OpenAI-compatible server used by the tests (no real API key needed).
const http = require('http');
function start(port = 0) {
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer test-key') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"error":{"message":"bad key"}}'); }
      if (req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'mock-small' }, { id: 'mock-large' }, { id: 'text-embedding-3-small' }] })); }
      if (req.url === '/v1/chat/completions') {
        const j = JSON.parse(body || '{}');
        const last = (j.messages || []).filter(m => m.role === 'user').pop();
        const reply = `Echo from ${j.model}: ${typeof last.content === 'string' ? last.content : 'ok'}\n\n\`\`\`js\nconsole.log(1)\n\`\`\``;
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        const parts = reply.match(/.{1,6}/gs);
        let i = 0;
        const t = setInterval(() => {
          if (i < parts.length) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] }) + '\n\n');
          else { res.write('data: [DONE]\n\n'); res.end(); clearInterval(t); }
        }, 15);
        res.on('close', () => clearInterval(t));
        return;
      }
      res.writeHead(404); res.end();
    });
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
}
module.exports = { start };
if (require.main === module) start(9911).then(s => console.log('mock llm on', s.address().port));
