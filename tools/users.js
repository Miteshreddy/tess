#!/usr/bin/env node
// Manage Titans members from the command line (stop the server first, then restart it):
//   node tools/users.js list
//   node tools/users.js add <name> [admin]      (asks for the password)
//   node tools/users.js passwd <name>
//   node tools/users.js disable|enable|remove <name>
const readline = require('readline');
const bcrypt = require('bcryptjs');
const db = require('../lib/db');
const D = db.data;
const [cmd, name, flag] = process.argv.slice(2);
const find = n => D.users.find(u => u.username === String(n || '').toLowerCase());
function ask(q) {
  return new Promise(res => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const mute = rl._writeToOutput; rl._writeToOutput = s => { if (s.includes(q)) mute.call(rl, s); };
    rl.question(q, a => { rl.close(); console.log(); res(a); });
  });
}
(async () => {
  if (cmd === 'list') { D.users.forEach(u => console.log(u.username.padEnd(16), u.role.padEnd(6), u.active === false ? 'disabled' : 'active')); }
  else if (cmd === 'add') {
    if (!/^[a-z0-9][a-z0-9_.-]{1,23}$/.test(name || '')) throw new Error('Username: 2-24 chars, a-z 0-9 . _ -');
    if (find(name)) throw new Error('Already exists');
    const pw = await ask('Password for ' + name + ': '); if (pw.length < 4) throw new Error('Password must be at least 4 characters');
    D.users.push({ id: db.uid(), username: name, role: flag === 'admin' ? 'admin' : 'user', hash: await bcrypt.hash(pw, 10), active: true, createdAt: Date.now(), lastSeen: 0 });
    console.log('Added ' + name);
  } else if (cmd === 'passwd') {
    const u = find(name); if (!u) throw new Error('No such user');
    const pw = await ask('New password: '); if (pw.length < 4) throw new Error('Password must be at least 4 characters');
    u.hash = await bcrypt.hash(pw, 10); console.log('Password updated');
  } else if (cmd === 'disable' || cmd === 'enable') { const u = find(name); if (!u) throw new Error('No such user'); u.active = cmd === 'enable'; console.log('Done'); }
  else if (cmd === 'remove') { const u = find(name); if (!u) throw new Error('No such user'); D.users = D.users.filter(x => x !== u); db.data.users = D.users; console.log('Removed'); }
  else { console.log('Usage: node tools/users.js list | add <name> [admin] | passwd <name> | disable|enable|remove <name>'); return; }
  db.flush();
})().catch(e => { console.error('Error: ' + e.message); process.exit(1); });
