// End-to-end test (Playwright + Chromium). Credentials come from the environment so no secret lives in the repo:
//   TT_GATE=<gate phrase> TT_ADMIN_PW=<admin password> TT_USER_PW=<member password> node test/e2e.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const mock = require('./mock-llm.js');
const { chromium } = require('playwright');

const GATE = process.env.TT_GATE, ADMIN_PW = process.env.TT_ADMIN_PW, USER_PW = process.env.TT_USER_PW;
if (!GATE || !ADMIN_PW || !USER_PW) { console.error('Set TT_GATE, TT_ADMIN_PW and TT_USER_PW'); process.exit(2); }
const PORT = 8123, ORIGIN = `http://127.0.0.1:${PORT}`, B = '/tessellator50', T = B + '/local/student/ttx';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const llm = await mock.start(9911);
fs.mkdirSync(path.join(data, 'gguf'), { recursive: true }); fs.writeFileSync(path.join(data, 'gguf', 'microsoft_Phi-4-mini-instruct-Q4_0.gguf'), 'fake'); // stand-in model file for the llama.cpp manager
const fakeLlama = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fake-llama-server.js');
const srv = spawn('node', ['server.js'], { cwd: path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: data, GATE_PHRASE: GATE, OLLAMA_HOST: 'http://127.0.0.1:1', LOCAL_OAI_HOST: 'http://127.0.0.1:9955', LLAMA_SERVER: fakeLlama }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
for (let i = 0; i < 60; i++) { try { if ((await fetch(ORIGIN + B + '/login/index.php')).ok) break; } catch (e) {} await sleep(250); }

const browser = await chromium.launch();
async function newUser(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); page.on('pageerror', e => { console.log('    pageerror[' + name + ']:', e.message); }); page.on('console', m => { if (m.type() === 'error') console.log('    console[' + name + ']:', m.text().slice(0, 200)); });
  return { ctx, page };
}
async function gateIn(page) {
  await page.goto(ORIGIN + B + '/login/index.php');
  for (let i = 1; i <= 3; i++) {
    await page.fill('#u', 'x'); await page.fill('#p', GATE); await page.click('#go');
    if (i < 3) await page.waitForSelector('#err:not([hidden])', { timeout: 4000 });
    else await page.waitForURL('**/dashboard.php', { timeout: 8000 });
  }
}
async function openTitans(page, user, pw) {
  await page.goto(ORIGIN + B + '/local/student/todays_titans.php');
  await page.waitForSelector('#authModal.on, #ttRoot:not([hidden])');
  if (await page.locator('#authModal.on').count()) { await page.fill('#lu', user); await page.fill('#lp', pw); await page.click('#lb'); }
  await page.waitForSelector('#ttRoot:not([hidden]) .tt-side', { timeout: 8000 });
}

try {
  console.log('Gate');
  const a = await newUser('admin');
  let r = await a.page.goto(ORIGIN + B + '/local/student/dashboard.php');
  ok(a.page.url().includes('/login/index.php'), 'dashboard redirects to login without the pass');
  const html = await a.page.content();
  ok(!/24BD1A6658|JITESH|admin|reds|yogi|jai/i.test(html), 'login page contains no user details');
  const post = async (pw, page = a.page) => page.evaluate(async ([u, p]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'x', password: p }) }); return [r.status, await r.json()]; }, [B + '/login/index.php', pw]);
  let g = await post('not-it'); ok(g[0] === 401 && /Wrong password/.test(g[1].error), 'random password → Wrong password');
  g = await post(GATE); ok(g[0] === 401 && /Wrong password/.test(g[1].error), 'gate phrase 1st time → Wrong password');
  g = await post('not-it'); ok(g[0] === 401, 'wrong in between does not count');
  g = await post(GATE); ok(g[0] === 401, 'gate phrase 2nd time → Wrong password');
  r = await a.page.goto(ORIGIN + B + '/local/student/dashboard.php'); ok(a.page.url().includes('/login/index.php'), 'still locked after two tries');
  g = await post(GATE); ok(g[0] === 200 && g[1].ok, 'gate phrase 3rd time → opens');
  await a.page.goto(ORIGIN + B + '/local/student/dashboard.php');
  ok(await a.page.locator('.logout').innerText() === 'Log out (JITESH YADAV KMIT)', 'nav shows "Log out (JITESH YADAV)"');
  ok((await a.page.content()).indexOf(ADMIN_PW) < 0, 'page never contains passwords');

  console.log('Portal pages');
  for (const p of ['dashboard', 'assignments', 'completedtasks', 'todays_titans', 'course_report', 'reports', 'api', 'studymaterial', 'feedback']) {
    const rs = await a.page.goto(`${ORIGIN}${B}/local/student/${p}.php`); ok(rs.status() === 200 && await a.page.locator('.nav').count() === 1, p + '.php renders');
  }
  const f12 = await a.page.evaluate(() => { const e = new KeyboardEvent('keydown', { key: 'F12', cancelable: true, bubbles: true }); document.dispatchEvent(e); return e.defaultPrevented; });
  ok(f12, 'F12 key is blocked');

  console.log('Titans lock');
  const anon = await fetch(ORIGIN + T + '/app.js'); ok(anon.status === 404, 'app.js hidden without portal pass');
  const bad = await a.page.evaluate(async t => (await fetch(t + '/app.js', { credentials: 'same-origin' })).status, T); ok(bad === 401, 'app.js refused without Titans login');
  const lg = await a.page.evaluate(async t => (await fetch(t + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'admin', password: 'nope' }) })).status, T); ok(lg === 401, 'bad Titans password refused');
  const unk = await a.page.evaluate(async t => (await fetch(t + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'nobody', password: 'safari' }) })).status, T); ok(unk === 401, 'unknown user refused');
  await openTitans(a.page, 'admin', ADMIN_PW);
  ok(await a.page.locator('.tt-nav button', { hasText: 'Admin' }).count() === 1, 'admin sees the Admin tab');

  console.log('Second user + realtime');
  const b = await newUser('reds'); await gateIn(b.page);
  await openTitans(b.page, 'reds', USER_PW);
  ok(await b.page.locator('.tt-nav button', { hasText: 'Admin' }).count() === 0, 'member has no Admin tab');
  ok(await b.page.locator('.tt-nav button', { hasText: 'Settings' }).count() === 1, 'member has a Settings tab');
  const mp = await b.page.evaluate(async t => (await fetch(t + '/admin/providers')).status, T); ok(mp === 200, 'member can manage AI providers');
  const mu = await b.page.evaluate(async t => (await fetch(t + '/admin/users')).status, T); ok(mu === 403, 'member cannot list users (403)');
  const forb = await b.page.evaluate(async t => (await fetch(t + '/admin/users', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'evil', password: 'xxxx' }) })).status, T); ok(forb === 403, 'member cannot add users (403)');
  const noh = await b.page.evaluate(async t => (await fetch(t + '/admin/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, T); ok(noh === 403 || noh === 400, 'POST without X-TT header refused');

  await a.page.locator('.tt-nav button', { hasText: 'Global chat' }).click();
  await b.page.locator('.tt-nav button', { hasText: 'Global chat' }).click();
  await a.page.fill('.comp textarea', 'hello from admin'); await a.page.keyboard.press('Enter');
  await b.page.waitForSelector('.msgs .bub:has-text("hello from admin")', { timeout: 4000 }).then(() => ok(true, 'global message arrives live in other browser'), () => ok(false, 'global message arrives live'));
  { const n1 = await a.page.locator('.msgs .bub:has-text("hello from admin")').count(); ok(n1 === 1, 'sender sees exactly one copy (saw ' + n1 + ')'); }
  await b.page.fill('.comp textarea', 'hi admin'); await b.page.keyboard.press('Enter');
  await a.page.waitForSelector('.msgs .bub:has-text("hi admin")', { timeout: 4000 }).then(() => ok(true, 'reply arrives live'), () => ok(false, 'reply arrives live'));

  // DM
  await a.page.locator('.tt-peer', { hasText: 'Reds' }).click();
  await a.page.fill('.comp textarea', 'private note'); await a.page.keyboard.press('Enter');
  await b.page.waitForFunction(() => document.querySelector('.tt-peer .tt-badge:not([hidden])'), null, { timeout: 4000 }).then(() => ok(true, 'DM unread badge shows'), () => ok(false, 'DM unread badge'));
  await b.page.locator('.tt-peer', { hasText: 'Admin' }).click();
  await b.page.waitForSelector('.msgs .bub:has-text("private note")', { timeout: 4000 }).then(() => ok(true, 'DM history visible to recipient'), () => ok(false, 'DM history visible to recipient'));
  await a.page.locator('.tt-nav button', { hasText: 'Global chat' }).click();
  ok(await a.page.locator('.msgs .bub:has-text("private note")').count() === 0, 'DM does not leak into global chat');

  console.log('Admin: users');
  await a.page.locator('.tt-nav button', { hasText: 'Admin' }).click();
  await a.page.fill('input[aria-label="New username"]', 'newbie'); await a.page.fill('input[aria-label="New password"]', 'pass1234'); await a.page.click('button:has-text("Add user")');
  await a.page.waitForSelector('.tbl td:has-text("Newbie")', { timeout: 4000 }).then(() => ok(true, 'admin adds a user'), () => ok(false, 'admin adds a user'));
  const nl = await b.page.evaluate(async t => (await fetch(t + '/boot')).json().then(j => j.users.map(u => u.username)), T); ok(nl.includes('newbie'), 'new user shows up for others live');
  const nb = await newUser('newbie'); await nb.page.goto(ORIGIN + B + '/login/index.php'); for (let i = 0; i < 3; i++) await post(GATE, nb.page);
  const nlog = await nb.page.evaluate(async t => (await fetch(t + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'newbie', password: 'pass1234' }) })).status, T); ok(nlog === 200, 'new user can sign in');
  await a.page.locator('.tbl tr:has-text("Newbie") button:has-text("Disable")').click();
  await sleep(500);
  const dis = await nb.page.evaluate(async t => (await fetch(t + '/boot')).status, T); ok(dis === 401, 'disabled user is locked out immediately');
  await a.page.locator('.tbl tr:has-text("Newbie") button:has-text("Delete")').click(); await a.page.click('.tmod .btn.dg');
  await a.page.waitForSelector('.tbl td:has-text("Newbie")', { state: 'detached', timeout: 4000 }).then(() => ok(true, 'admin deletes a user'), () => ok(false, 'admin deletes a user'));

  console.log('Files');
  await a.page.locator('.tt-nav button', { hasText: 'Files' }).click();
  await a.page.waitForSelector('.frow:has-text(".crx")', { timeout: 4000 }).then(() => ok(true, 'seeded CRX is in the uploaded files'), () => ok(false, 'seeded CRX is in the uploaded files'));
  const tmpf = path.join(data, 'note.txt'); fs.writeFileSync(tmpf, 'file body 123');
  await a.page.setInputFiles('.dz ~ input[type=file]', tmpf);
  await a.page.waitForSelector('.frow:has-text("note.txt")', { timeout: 5000 }).then(() => ok(true, 'file uploads'), () => ok(false, 'file uploads'));
  await b.page.locator('.tt-nav button', { hasText: 'Files' }).click();
  await b.page.waitForSelector('.frow:has-text("note.txt")', { timeout: 4000 }).then(() => ok(true, 'other user sees the file'), () => ok(false, 'other user sees the file'));
  const dl = await b.page.evaluate(async t => { const j = await (await fetch(t + '/files')).json(); const f = j.files.find(x => x.name === 'note.txt'); return (await fetch(t + '/files/' + f.id)).text(); }, T); ok(dl === 'file body 123', 'download returns the exact content');
  const crx = await b.page.evaluate(async t => { const j = await (await fetch(t + '/files')).json(); const f = j.files.find(x => x.name.endsWith('.crx')); const r = await fetch(t + '/files/' + f.id); const u = new Uint8Array(await r.arrayBuffer()); return String.fromCharCode(...u.slice(0, 4)); }, T); ok(crx === 'Cr24', 'CRX downloads intact');

  console.log('AI providers + chat');
  await a.page.locator('.tt-nav button', { hasText: 'AI assistant' }).click();
  await a.page.locator('.mdl').click();
  ok(await a.page.locator('.mpop .mopt').filter({ hasText: 'Titan' }).count() >= 1, 'on-device models listed in picker');
  ok(await a.page.locator('.mpop .mopt', { hasText: 'Titan Coder (Gemma' }).count() === 1 && await a.page.locator('.mpop .mopt', { hasText: 'Titan Coder Pro' }).count() === 1, 'both coding models offered in picker');
  await a.page.keyboard.press('Escape'); await a.page.locator('.tt-nav button', { hasText: 'AI assistant' }).click();
  ok(await a.page.locator('.dlbox .btn', { hasText: 'Install' }).count() >= 1, 'install button for offline models on the AI start screen');
  await a.page.locator('.mdl').click();
  ok(await a.page.locator('.mpop .mopt', { hasText: 'Titan Phone Coder' }).count() === 1, 'llama.cpp host model auto-started and listed');
  await a.page.locator('.mpop .mopt', { hasText: 'Titan Phone Coder' }).click();
  await a.page.fill('.comp textarea', 'reverse a list'); await a.page.keyboard.press('Enter');
  await a.page.waitForSelector('.ai-row.a:has-text("Phone engine (titan-phone-coder")', { timeout: 8000 }).then(() => ok(true, 'answer streams from the llama.cpp host engine'), () => ok(false, 'llama.cpp host answer'));
  await a.page.waitForSelector('.ai-row.a:has-text("system starts: You are Titan Coder")', { timeout: 6000 }).then(() => ok(true, 'coding system prompt is applied to the host model'), () => ok(false, 'coding system prompt is applied to the host model'));
  await a.page.locator('.tt-nav button', { hasText: 'Admin' }).click();
  await a.page.locator('.tabs button', { hasText: 'AI providers' }).click();
  await a.page.selectOption('select[aria-label=Provider]', 'custom'); await a.page.fill('input[placeholder="Display name (optional)"]', 'Mock');
  await a.page.fill('input[placeholder="https://…/v1"]', 'http://127.0.0.1:9911/v1'); await a.page.fill('input[placeholder="API key"]', 'test-key');
  await a.page.click('button:has-text("Add & fetch models")');
  await a.page.waitForSelector('.frow:has-text("Mock")', { timeout: 6000 }).then(() => ok(true, 'admin adds an AI provider'), () => ok(false, 'admin adds an AI provider'));
  ok(await a.page.locator('.frow:has-text("2 models")').count() === 1, 'models auto-discovered (embedding model filtered out)');
  ok(!(await a.page.content()).includes('test-key'), 'API key is never shown back');
  await b.page.locator('.tt-nav button', { hasText: 'AI assistant' }).click();
  await b.page.waitForFunction(() => true); await sleep(800);
  await b.page.locator('.mdl').click();
  await b.page.waitForSelector('.mpop .mopt:has-text("mock-small")', { timeout: 6000 }).then(() => ok(true, 'new models appear in a member\'s chatbot automatically'), () => ok(false, 'models appear automatically'));
  await b.page.locator('.mpop .mopt:has-text("mock-small")').click();
  await b.page.fill('.comp textarea', 'ping 42'); await b.page.keyboard.press('Enter');
  await b.page.waitForSelector('.ai-row.a .md:has-text("Echo from mock-small: ping 42")', { timeout: 8000 }).then(() => ok(true, 'AI answer streams back'), async () => { ok(false, 'AI answer streams back', (await b.page.locator('.ai-msgs').innerText()).slice(0, 300)); });
  ok(await b.page.locator('.ai-row.a pre code:has-text("console.log")').count() === 1, 'markdown code block rendered');
  await b.page.locator('.mdl').click(); await b.page.locator('.mpop .mopt:has-text("mock-large")').click();
  await b.page.fill('.comp textarea', 'second'); await b.page.keyboard.press('Enter');
  await b.page.waitForSelector('.ai-row.a .md:has-text("Echo from mock-large: second")', { timeout: 8000 }).then(() => ok(true, 'switching model mid-chat works'), () => ok(false, 'switching model mid-chat works'));
  await b.page.locator('.acts button[title=Regenerate]').click();
  await sleep(1500); ok(await b.page.locator('.ai-row.u').count() === 2, 'regenerate keeps the conversation intact');
  await b.page.reload(); await openTitans(b.page, 'reds', USER_PW).catch(() => {});
  await b.page.locator('.tt-nav button', { hasText: 'AI assistant' }).click();
  await b.page.waitForSelector('.ai-it', { timeout: 4000 }).then(async () => { await b.page.locator('.ai-it').first().click(); await b.page.waitForSelector('.ai-row.u', { timeout: 3000 }); ok(await b.page.locator('.ai-row.u').count() === 2, 'chat history persists after reload'); }, () => ok(false, 'chat history persists after reload'));

  console.log('Other users cannot read my chats');
  const chats = await a.page.evaluate(async t => (await fetch(t + '/chats')).json(), T); ok(chats.chats.length === 1 && chats.chats[0].title === 'reverse a list', 'admin sees only his own AI chat, none of the member\'s');

  console.log('Logout');
  await b.page.locator('.tt-me .ib.dng').click(); await b.page.waitForLoadState();
  const after = await b.page.evaluate(async t => (await fetch(t + '/boot')).status, T); ok(after === 401, 'locking signs the member out');
} catch (e) { fail++; console.log('FATAL', e); }
finally {
  await browser.close(); srv.kill(); llm.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log('--- server log ---\n' + log.slice(-1500));
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
}
