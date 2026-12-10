// End-to-end test (Playwright + Chromium). Credentials come from the environment so no secret lives in the repo:
//   TT_ADMIN_PW=<admin password> TT_USER_PW=<member password> node test/e2e.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const mock = require('./mock-llm.js');
const { chromium } = require('playwright');

const ADMIN_PW = process.env.TT_ADMIN_PW, USER_PW = process.env.TT_USER_PW;
if (!ADMIN_PW || !USER_PW) { console.error('Set TT_ADMIN_PW and TT_USER_PW'); process.exit(2); }
const PORT = 8123, ORIGIN = `http://127.0.0.1:${PORT}`, B = '/tessellator50', T = B + '/local/student/ttx';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const llm = await mock.start(9911);
fs.mkdirSync(path.join(data, 'gguf'), { recursive: true }); fs.writeFileSync(path.join(data, 'gguf', 'microsoft_Phi-4-mini-instruct-Q4_0.gguf'), 'fake'); // stand-in model file for the llama.cpp manager
const fakeLlama = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fake-llama-server.js');
const srv = spawn('node', ['server.js'], { cwd: path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: data, OLLAMA_HOST: 'http://127.0.0.1:1', LOCAL_OAI_HOST: 'http://127.0.0.1:9955', LLAMA_SERVER: fakeLlama }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
for (let i = 0; i < 60; i++) { try { if ((await fetch(ORIGIN + B + '/login/index.php')).ok) break; } catch (e) {} await sleep(250); }

const browser = await chromium.launch();
async function newUser(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); page.on('pageerror', e => { console.log('    pageerror[' + name + ']:', e.message); }); page.on('console', m => { if (m.type() === 'error') console.log('    console[' + name + ']:', m.text().slice(0, 200)); });
  return { ctx, page };
}
async function gateIn(page, user = 'admin', pw = ADMIN_PW) {
  await page.goto(ORIGIN + B + '/login/index.php');
  await page.fill('#u', user); await page.fill('#p', pw); await page.click('#go');
  await page.waitForURL('**/dashboard.php', { timeout: 8000 });
}
async function openTitans(page) {
  await page.goto(ORIGIN + B + '/local/student/todays_titans.php');
  await page.waitForSelector('#ttRoot:not([hidden]) .tt-side', { timeout: 8000 });
}

try {
  console.log('Gate');
  const a = await newUser('admin');
  let r = await a.page.goto(ORIGIN + B + '/local/student/dashboard.php');
  ok(a.page.url().includes('/login/index.php'), 'dashboard redirects to login without the pass');
  const html = await a.page.content();
  ok(!/24BD1A6658|JITESH|admin|reds|yogi|jai/i.test(html), 'login page contains no user details');
  const post = async (u, pw, page = a.page) => page.evaluate(async ([url, u, p]) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }); return [r.status, await r.json()]; }, [B + '/login/index.php', u, pw]);
  let g = await post('admin', 'not-it'); ok(g[0] === 401 && /Invalid/.test(g[1].error), 'wrong password refused');
  g = await post('nobody', USER_PW); ok(g[0] === 401, 'unknown user refused');
  g = await post('yogi', USER_PW); ok(g[0] === 401, 'old account yogi removed');
  r = await a.page.goto(ORIGIN + B + '/local/student/dashboard.php'); ok(a.page.url().includes('/login/index.php'), 'still locked after wrong logins');
  g = await post('raj', USER_PW); ok(g[0] === 200 && g[1].ok, 'raj can sign in');
  await a.ctx.clearCookies();
  await gateIn(a.page, 'admin', ADMIN_PW); ok(true, 'admin signs in on the login page');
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
  const lg = await a.page.evaluate(async t => (await fetch(t + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'admin', password: 'nope' }) })).status, T); ok(lg === 401, 'bad Titans password refused');
  const unk = await a.page.evaluate(async t => (await fetch(t + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: 'nobody', password: 'safari' }) })).status, T); ok(unk === 401, 'unknown user refused');
  await openTitans(a.page); ok(await a.page.locator('#authModal.on').count() === 0, 'Titans opens directly, no second login');
  ok(await a.page.locator('.tt-nav button', { hasText: 'Admin' }).count() === 1, 'admin sees the Admin tab');

  console.log('Second user + realtime');
  const b = await newUser('reds'); await gateIn(b.page, 'reds', USER_PW);
  await openTitans(b.page);
  ok(await b.page.locator('.tt-nav button', { hasText: 'Admin' }).count() === 0, 'member has no Admin tab');
  ok(await b.page.locator('.tt-nav button', { hasText: 'Settings' }).count() === 1, 'member has a Settings tab');
  console.log('Network address');
  await b.page.locator('.tt-nav button', { hasText: 'Settings' }).click(); await b.page.locator('.tabs button', { hasText: 'Settings' }).click();
  await b.page.waitForFunction(() => /now shows/.test((document.getElementById('tt-net-set') || {}).textContent || ''), null, { timeout: 5000 });
  await b.page.fill('input[aria-label="IPv4 address"]', '999.1.1.1'); await b.page.click('button:has-text("Save address")');
  await b.page.waitForSelector('.note.er:has-text("IPv4")', { timeout: 4000 }).then(() => ok(true, 'bad IPv4 is refused'), async () => ok(false, 'bad IPv4 is refused: ' + await b.page.evaluate(() => [...document.querySelectorAll('.tcard .note')].map(x => x.className + ':' + x.textContent).join(' | '))));
  await b.page.fill('input[aria-label="IPv4 address"]', '192.168.50.7'); await b.page.click('button:has-text("Save address")');
  await b.page.waitForFunction(() => /192\.168\.50\.7:8123/.test(document.getElementById('tt-net').textContent), null, { timeout: 5000 }).then(() => ok(true, 'new IPv4 shows on the site at once'), () => ok(false, 'new IPv4 shows on the site at once'));
  await a.page.waitForFunction(() => /192\.168\.50\.7/.test((document.getElementById('tt-net') || {}).textContent || ''), null, { timeout: 25000 }).then(() => ok(true, 'other open pages update too'), () => ok(false, 'other open pages update too'));
  await b.page.click('button:has-text("Use automatic")'); await b.page.waitForFunction(() => !/192\.168\.50\.7/.test(document.getElementById('tt-net-set').textContent), null, { timeout: 5000 }).then(() => ok(true, 'automatic address restored'), () => ok(false, 'automatic address restored'));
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
  const nb = await newUser('newbie'); await nb.page.goto(ORIGIN + B + '/login/index.php'); 
  const nlog = (await post('newbie', 'pass1234', nb.page))[0]; ok(nlog === 200, 'new user can sign in');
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
  ok(await a.page.locator('.mpop .mopt', { hasText: /Titan (Nano|Phone Coder|Mini)/ }).count() === 0, 'old local models removed');
  await a.page.waitForSelector('.mpop .mopt:has-text("Titan Fast")', { timeout: 15000 }).then(() => ok(true, 'Titan Fast runs on the device and is listed'), () => ok(false, 'Titan Fast listed'));
  await a.page.locator('.mpop .mopt', { hasText: 'Titan Fast' }).first().click();
  await a.page.fill('.comp textarea', 'reverse a list'); await a.page.keyboard.press('Enter');
  await a.page.waitForSelector('.ai-row.a:has-text("Phone engine (titan-fast")', { timeout: 10000 }).then(() => ok(true, 'answer streams from the on-device model'), () => ok(false, 'answer streams from the on-device model'));
  ok(await a.page.locator('.ai-row.a:has-text("secret plan")').count() === 0, 'model thinking is hidden, only the answer is shown');
  await a.page.locator('.tt-nav button', { hasText: 'Admin' }).click();
  await a.page.locator('.tabs button', { hasText: 'AI providers' }).click();
  ok(await a.page.locator('select[aria-label=Provider]').count() === 0 || !(await a.page.locator('select[aria-label=Provider]').isVisible()), 'key form has no provider dropdown');
  await a.page.fill('.tcard input[placeholder^="Paste any API key"]', 'not-a-real-key-123'); await a.page.click('button:has-text("Add key")');
  await a.page.waitForSelector('.note.er:has-text("not accepted")', { timeout: 30000 }).then(() => ok(true, 'unknown key gives a clear error'), () => ok(false, 'unknown key gives a clear error'));
  const addm = await a.page.evaluate(async t => (await fetch(t + '/admin/providers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ preset: 'custom', name: 'Mock', baseUrl: 'http://127.0.0.1:9911/v1', key: 'test-key' }) })).status, T);
  ok(addm === 200, 'custom provider can still be added through the API');
  await a.page.locator('.tabs button', { hasText: 'Settings' }).click(); await a.page.locator('.tabs button', { hasText: 'AI providers' }).click();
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
  await b.page.reload(); await gateIn(b.page, 'reds', USER_PW).catch(() => {}); await openTitans(b.page).catch(() => {});
  await b.page.locator('.tt-nav button', { hasText: 'AI assistant' }).click();
  await b.page.waitForSelector('.ai-it', { timeout: 4000 }).then(async () => { await b.page.locator('.ai-it').first().click(); await b.page.waitForSelector('.ai-row.u', { timeout: 3000 }); ok(await b.page.locator('.ai-row.u').count() === 2, 'chat history persists after reload'); }, () => ok(false, 'chat history persists after reload'));

  console.log('Other users cannot read my chats');
  const chats = await a.page.evaluate(async t => (await fetch(t + '/chats')).json(), T); ok(chats.chats.every(c => !/ping 42/.test(c.title)), 'admin sees only his own AI chats, none of the member\'s');

  console.log('Logout');
  await b.page.locator('.tt-me .ib.dng').click(); await b.page.waitForURL('**/login/index.php', { timeout: 6000 });
  const after = await b.page.evaluate(async t => (await fetch(t + '/boot')).status, T); ok(after === 401 || after === 404, 'locking signs the member out');
} catch (e) { fail++; console.log('FATAL', e); }
finally {
  await browser.close(); srv.kill(); llm.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log('--- server log ---\n' + log.slice(-1500));
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
}
