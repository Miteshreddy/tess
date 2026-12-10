/* Today's Titans workspace – global chat, direct messages, files, AI assistant, admin.
   Delivered only to signed-in members (see lib/titans-api.js). */
(function () {
  'use strict';
  var A, S, root, es = null, worker = null, dead = false;

  /* ───────────── tiny helpers ───────────── */
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) for (var k in props) {
      var v = props[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(e, x); });
    else e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  var ICON = {
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16.2h6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4 9.5 6-.4.9-1.3 2.3-2.7 3.6M6.5 7.6C4.6 9 3.3 10.9 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.8-.3 4-.9"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    send: '<path d="M4 12l16-8-6 16-3-7z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    clip: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    redo: '<path d="M20 5v5h-5"/><path d="M19.5 10A8 8 0 1 0 20 14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
    dl: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    refresh: '<path d="M20 5v5h-5"/><path d="M4 19v-5h5"/><path d="M5.5 9A7.5 7.5 0 0 1 19 10M18.5 15A7.5 7.5 0 0 1 5 14"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>'
  };
  function ic(n) { var s = document.createElement('span'); s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICON[n] || '') + '</svg>'; return s.firstChild; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayLabel(ts) {
    var d = new Date(ts), n = new Date(), y = new Date(Date.now() - 864e5);
    if (d.toDateString() === n.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' });
  }
  function size(n) { if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB'; return (n / 1073741824).toFixed(2) + ' GB'; }
  function ago(ts) { if (!ts) return 'never'; var s = (Date.now() - ts) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return Math.floor(s / 86400) + ' d ago'; }
  function color(name) { var x = 0; for (var i = 0; i < name.length; i++) x = (x * 31 + name.charCodeAt(i)) % 360; return 'hsl(' + x + ',52%,42%)'; }
  function uname(id) { var u = S.byId[id]; return u ? u.name : 'Someone'; }
  function avatar(id, label) {
    var u = S.byId[id], n = u ? u.name : (label || '?');
    var a = h('div', { class: 'av', style: 'background:' + (label === 'AI' ? 'linear-gradient(135deg,#4c86ff,#8a5cff)' : color(n)), text: label || n[0].toUpperCase() });
    if (u && !label) a.appendChild(h('i', { class: S.online[id] ? 'on' : '', 'data-pres': id }));
    return a;
  }
  var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  function nearBottom(el) { return el.scrollHeight - el.scrollTop - el.clientHeight < 140; }
  function toBottom(el) { el.scrollTop = el.scrollHeight; }

  function toast(msg, err) {
    var t = h('div', { class: 'ttoast' + (err ? ' er' : ''), text: msg });
    root.appendChild(t); setTimeout(function () { t.remove(); }, err ? 4200 : 2200);
  }
  function modal(build) {
    var m = h('div', { class: 'tmod' }), box = h('div', { class: 'box' });
    m.appendChild(box); root.appendChild(m);
    function close() { m.remove(); }
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    build(box, close);
    return close;
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (res) {
      modal(function (b, close) {
        b.appendChild(h('h3', { text: title })); b.appendChild(h('p', { text: text }));
        b.appendChild(h('div', { class: 'row' },
          h('button', { class: 'btn gh', text: 'Cancel', onclick: function () { close(); res(false); } }),
          h('button', { class: 'btn' + (danger ? ' dg' : ''), text: okLabel || 'OK', onclick: function () { close(); res(true); } })));
      });
    });
  }
  function promptBox(title, label, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      modal(function (b, close) {
        var inp = h('input', { type: opts.type || 'text', value: opts.value || '', placeholder: label, autocomplete: 'off', spellcheck: 'false' });
        function ok() { var v = inp.value; close(); res(v); }
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { close(); res(null); } });
        b.appendChild(h('h3', { text: title })); if (opts.text) b.appendChild(h('p', { text: opts.text })); b.appendChild(inp);
        b.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn gh', text: 'Cancel', onclick: function () { close(); res(null); } }), h('button', { class: 'btn', text: opts.ok || 'Save', onclick: ok })));
        setTimeout(function () { inp.focus(); inp.select(); }, 30);
      });
    });
  }
  function lightbox(src) {
    var l = h('div', { class: 'lightbox', onclick: function () { l.remove(); } }, h('img', { src: src, alt: '' }));
    root.appendChild(l);
  }

  /* ───────────── network ───────────── */
  async function api(path, o) {
    o = o || {};
    var opt = { method: o.method || 'GET', credentials: 'same-origin', headers: { 'X-TT': '1' } };
    if (o.body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(o.body); }
    var r = await fetch(A.api + path, opt), j = null;
    try { j = await r.json(); } catch (e) {}
    if (r.status === 401) { onLocked(); throw new Error('Session ended'); }
    if (!r.ok) { var er = new Error((j && j.error) || ('Request failed (' + r.status + ')')); er.data = j; throw er; }
    return j;
  }
  function upload(files, scope, onprog) {
    return new Promise(function (res, rej) {
      var fd = new FormData(); for (var i = 0; i < files.length; i++) fd.append('files', files[i], files[i].name);
      var x = new XMLHttpRequest(); x.open('POST', A.api + '/files?scope=' + encodeURIComponent(scope)); x.withCredentials = true; x.setRequestHeader('X-TT', '1');
      x.upload.onprogress = function (e) { if (e.lengthComputable && onprog) onprog(e.loaded / e.total); };
      x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} if (x.status === 401) { onLocked(); return rej(new Error('Session ended')); } x.status < 300 ? res(j.files || []) : rej(new Error(j.error || 'Upload failed')); };
      x.onerror = function () { rej(new Error('Network error while uploading')); };
      x.send(fd);
    });
  }
  function onLocked() { if (dead) return; kill(); A.lock(); }
  function kill() {
    dead = true;
    try { es && es.close(); } catch (e) {} es = null;
    try { worker && worker.terminate(); } catch (e) {} worker = null;
    try { root && (root.innerHTML = ''); } catch (e) {}
    document.body.classList.remove('tt-on');
  }
  window.__ttKill = kill;

  /* ───────────── markdown (safe: everything is escaped first) ───────────── */
  function inl(s) {
    s = esc(s);
    var codes = [];
    s = s.replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, '$1<em>$2</em>').replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    return s.replace(/\u0000(\d+)\u0000/g, function (m, i) { return '<code>' + codes[+i] + '</code>'; });
  }
  function blocks(t) {
    var L = t.split('\n'), out = '', i = 0, para = [];
    function flush() { if (para.length) { out += '<p>' + para.map(inl).join('<br>') + '</p>'; para = []; } }
    while (i < L.length) {
      var l = L[i], m;
      if (!l.trim()) { flush(); i++; continue; }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { flush(); out += '<h' + m[1].length + '>' + inl(m[2]) + '</h' + m[1].length + '>'; i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out += '<hr>'; i++; continue; }
      if (/^\s*[-*+]\s+/.test(l)) { flush(); out += '<ul>'; while (i < L.length && /^\s*[-*+]\s+/.test(L[i])) { out += '<li>' + inl(L[i].replace(/^\s*[-*+]\s+/, '')) + '</li>'; i++; } out += '</ul>'; continue; }
      if (/^\s*\d+[.)]\s+/.test(l)) { flush(); out += '<ol>'; while (i < L.length && /^\s*\d+[.)]\s+/.test(L[i])) { out += '<li>' + inl(L[i].replace(/^\s*\d+[.)]\s+/, '')) + '</li>'; i++; } out += '</ol>'; continue; }
      if (/^>\s?/.test(l)) { flush(); var q = []; while (i < L.length && /^>\s?/.test(L[i])) { q.push(L[i].replace(/^>\s?/, '')); i++; } out += '<blockquote>' + q.map(inl).join('<br>') + '</blockquote>'; continue; }
      if (l.indexOf('|') >= 0 && i + 1 < L.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(L[i + 1])) {
        flush();
        var cells = function (r) { return r.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
        out += '<table><thead><tr>' + cells(l).map(function (c) { return '<th>' + inl(c) + '</th>'; }).join('') + '</tr></thead><tbody>'; i += 2;
        while (i < L.length && L[i].indexOf('|') >= 0 && L[i].trim()) { out += '<tr>' + cells(L[i]).map(function (c) { return '<td>' + inl(c) + '</td>'; }).join('') + '</tr>'; i++; }
        out += '</tbody></table>'; continue;
      }
      para.push(l); i++;
    }
    flush(); return out;
  }
  var COPYSVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  function md(src) {
    var parts = String(src).split('```'), out = '';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (i % 2) {
        var nl = p.indexOf('\n'), lang = '', code = p;
        if (nl >= 0) { lang = p.slice(0, nl).trim(); code = p.slice(nl + 1); }
        out += '<pre><div class="tph"><span>' + esc(lang || 'code') + '</span><button data-copy="1" type="button" title="Copy code" aria-label="Copy code">' + COPYSVG + '<em>Copy code</em></button></div><code>' + esc(code.replace(/\n$/, '')) + '</code></pre>';
      } else out += blocks(p);
    }
    return out;
  }
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).catch(function () { return legacyCopy(t); });
    return legacyCopy(t);
  }
  function legacyCopy(t) {
    var ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {} ta.remove(); return Promise.resolve();
  }

  /* ───────────── realtime ───────────── */
  function connect() {
    if (dead) return;
    es = new EventSource(A.api + '/events');
    function on(n, f) { es.addEventListener(n, function (e) { var d = {}; try { d = JSON.parse(e.data); } catch (x) {} if (!dead) f(d); }); }
    on('hello', function (d) { setOnline(d.online || []); if (S.view.resync) S.view.resync(); S.hadConn = true; });
    on('presence', function (d) { S.online[d.uid] = d.online; if (S.byId[d.uid] && d.lastSeen) S.byId[d.uid].lastSeen = d.lastSeen; paintPresence(); });
    on('global', function (m) {
      if (S.view.k === 'global' && S.view.on) S.view.on.global(m);
      else if (m.uid !== S.me.id) { S.unread.global++; paintBadges(); }
    });
    on('dm', function (m) {
      var peer = m.from === S.me.id ? m.to : m.from;
      if (S.view.k === 'dm' && S.view.peer === peer && S.view.on) S.view.on.dm(m);
      else if (m.to === S.me.id) { S.unread.dm[peer] = (S.unread.dm[peer] || 0) + 1; paintBadges(); }
    });
    on('del', function (d) { S.view.on && S.view.on.del && S.view.on.del(d); });
    on('typing', function (d) { S.view.on && S.view.on.typing && S.view.on.typing(d); });
    on('files', function () { S.view.on && S.view.on.files && S.view.on.files(); });
    on('cleared', function () { S.view.on && S.view.on.cleared && S.view.on.cleared(); });
    on('models', function () { loadModels(); });
    on('net', function (d) { S.net = d; paintNet(); });
    on('users', function () { loadUsers(); if (S.view.on && S.view.on.users) S.view.on.users(); });
    on('kick', function () { onLocked(); });
    es.onerror = function () {
      setTimeout(function () { if (dead) return; fetch(A.api + '/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { if (!j.authed) onLocked(); }).catch(function () {}); }, 2500);
    };
  }
  function setOnline(ids) { S.online = {}; ids.forEach(function (i) { S.online[i] = true; }); paintPresence(); }
  function paintPresence() {
    root.querySelectorAll('[data-pres]').forEach(function (i) { i.className = S.online[i.getAttribute('data-pres')] ? 'on' : ''; });
    var s = root.querySelector('#presTxt'); if (s && S.view.k === 'dm') s.textContent = S.online[S.view.peer] ? 'online' : 'last seen ' + ago((S.byId[S.view.peer] || {}).lastSeen);
  }
  async function loadUsers() {
    try {
      var b = await api('/boot'); S.users = b.users; S.byId = {}; b.users.forEach(function (u) { S.byId[u.id] = u; }); S.me = b.me; S.net = b.net; S.byId[S.me.id] = b.me;
      setOnline(b.online || []); renderPeople();
    } catch (e) {}
  }

  /* ───────────── layout ───────────── */
  function start(opts) {
    A = opts; root = opts.root; dead = false; document.body.classList.add('tt-on');
    S = { me: opts.me, users: [], byId: {}, online: {}, unread: { global: 0, dm: {} }, view: { k: '' }, models: [], offline: [], chats: [], modelsAt: 0, hadConn: false, gpu: { ok: false, f16: false } };
    detectGpu();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {} // keep downloaded models on this device
    S.byId[S.me.id] = S.me;
    root.innerHTML = '';
    root.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-copy]');
      if (b) {
        var code = b.closest('pre').querySelector('code'), label = b.querySelector('em');
        copyText(code.textContent).then(function () { if (label) label.textContent = 'Copied!'; b.classList.add('ok'); setTimeout(function () { if (label) label.textContent = 'Copy code'; b.classList.remove('ok'); }, 1500); }).catch(function () { if (label) label.textContent = 'Press Ctrl+C'; });
      }
    });
    api('/boot').then(function (b) {
      S.me = b.me; S.net = b.net; paintNet(); S.users = b.users; S.unread = b.unread || S.unread; S.byId = {}; b.users.forEach(function (u) { S.byId[u.id] = u; }); S.byId[S.me.id] = S.me; S.maxMB = b.settings.maxUploadMB;
      S.online = {}; (b.online || []).forEach(function (i) { S.online[i] = true; });
      shell(); connect(); loadModels(); go({ k: 'global' });
      document.addEventListener('visibilitychange', function () { if (!document.hidden && !dead && Date.now() - S.modelsAt > 60000) loadModels(); });
      setInterval(function () { if (!dead && !document.hidden) loadModels(); }, 5 * 60000);
    }).catch(function () { root.appendChild(h('div', { class: 'sys', text: 'Could not load the workspace.' })); });
  }
  window.TitansApp = { start: start };

  var side, main, peopleEl, navBtns = {};
  function shell() {
    var admin = S.me.role === 'admin';
    peopleEl = h('div', { class: 'tt-people' });
    var nav = h('div', { class: 'tt-nav' });
    [['global', 'globe', 'Global chat'], ['ai', 'bot', 'AI assistant'], ['files', 'folder', 'Files']].concat([['admin', 'shield', admin ? 'Admin' : 'Settings']]).forEach(function (x) {
      var b = h('button', { onclick: function () { go({ k: x[0] }); } }, ic(x[1]), h('span', { text: x[2] }), x[0] === 'global' ? h('span', { class: 'tt-badge', id: 'bg-global', hidden: true }) : null);
      navBtns[x[0]] = b; nav.appendChild(b);
    });
    side = h('div', { class: 'tt-side' },
      h('div', { class: 'tt-brand' }, h('div', { class: 'tt-logo', text: 'TP' }), h('div', null, h('b', { text: 'Todays Titans' }), h('small', { text: 'private workspace' }))),
      nav, h('div', { class: 'tt-sec', text: 'Direct messages' }), peopleEl,
      h('div', { class: 'tt-me' }, avatar(S.me.id), h('div', { class: 'nm' }, h('b', { text: S.me.name }), h('small', { text: admin ? 'Administrator' : 'Member' })),
        h('button', { class: 'ib', title: 'Hide (Esc Esc)', 'aria-label': 'Hide', onclick: function () { A.hide(); } }, ic('eyeoff')),
        h('button', { class: 'ib dng', title: 'Sign out', 'aria-label': 'Sign out', onclick: function () { kill(); A.lock(); } }, ic('lock'))),
      h('div', { class: 'tt-net', id: 'tt-net' }));
    paintNet();
    main = h('div', { class: 'tt-main' });
    var wrap = h('div', { class: 'tt' }, side, main);
    root.appendChild(wrap); S.wrap = wrap;
    function fit() { if (dead) return; window.scrollTo(0, 0); var top = wrap.getBoundingClientRect().top; wrap.style.height = Math.max(380, window.innerHeight - Math.max(0, top)) + 'px'; }
    fit(); window.addEventListener('resize', fit); window.addEventListener('orientationchange', function () { setTimeout(fit, 200); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (!dead) { var top = wrap.getBoundingClientRect().top; wrap.style.height = Math.max(380, window.visualViewport.height - Math.max(0, top)) + 'px'; } });
    wrap.addEventListener('click', function (e) { if (wrap.classList.contains('open') && !e.target.closest('.tt-side') && !e.target.closest('.tt-burger')) wrap.classList.remove('open'); });
    renderPeople();
  }
  // "Open on other devices" address, kept up to date when it changes in Settings or the Wi-Fi changes
  function paintNet() {
    var n = S.net || {}, el = document.getElementById('tt-net');
    if (el) { el.textContent = n.url ? 'Other devices: ' + n.url : ''; el.title = 'Open this address on any phone or laptop on the same Wi-Fi'; }
    var se = document.getElementById('tt-net-set'); if (se) se.textContent = n.url ? 'The site now shows: ' + n.url + (n.manual ? ' (set by you)' : ' (detected automatically)') : 'No Wi-Fi address found.';
  }
  function renderPeople() {
    if (!peopleEl) return;
    peopleEl.innerHTML = '';
    S.users.filter(function (u) { return u.id !== S.me.id; }).sort(function (a, b) { return (S.online[b.id] ? 1 : 0) - (S.online[a.id] ? 1 : 0) || a.name.localeCompare(b.name); }).forEach(function (u) {
      var n = S.unread.dm[u.id] || 0;
      var b = h('button', { class: 'tt-peer' + (S.view.k === 'dm' && S.view.peer === u.id ? ' on' : ''), 'data-peer': u.id, onclick: function () { go({ k: 'dm', peer: u.id }); } },
        avatar(u.id), h('span', { text: u.name }), h('span', { class: 'tt-badge', hidden: !n, text: n || '' }));
      peopleEl.appendChild(b);
    });
    if (S.users.length <= 1) peopleEl.appendChild(h('div', { class: 'note', style: 'padding:8px 10px', text: 'No one else yet.' }));
  }
  function paintBadges() {
    var g = root.querySelector('#bg-global'); if (g) { g.hidden = !S.unread.global; g.textContent = S.unread.global || ''; }
    root.querySelectorAll('.tt-peer').forEach(function (b) {
      var n = S.unread.dm[b.getAttribute('data-peer')] || 0, bd = b.querySelector('.tt-badge'); bd.hidden = !n; bd.textContent = n || '';
    });
  }
  function topbar(title, sub, extra) {
    return h('div', { class: 'tt-top' }, h('button', { class: 'ib tt-burger', 'aria-label': 'Menu', onclick: function () { S.wrap.classList.toggle('open'); } }, ic('menu')),
      h('h2', null, title, sub ? h('small', { id: 'presTxt', text: sub }) : null), extra || null);
  }
  function go(v) {
    if (S.view.cleanup) try { S.view.cleanup(); } catch (e) {}
    S.view = v; v.on = null;
    S.wrap.classList.remove('open');
    Object.keys(navBtns).forEach(function (k) { navBtns[k].classList.toggle('on', k === v.k); });
    renderPeople();
    main.innerHTML = '';
    ({ global: viewChat, dm: viewChat, ai: viewAI, files: viewFiles, admin: viewAdmin })[v.k](v);
  }

  /* ───────────── composer ───────────── */
  function composer(o) {
    var ta = h('textarea', { rows: 1, placeholder: o.placeholder || 'Message…', maxlength: o.max || 8000, 'aria-label': 'Message' });
    var pend = [], uploading = 0, busy = false;
    var chips = h('div', { class: 'pending', hidden: true });
    var sendB = h('button', { class: 'send', 'aria-label': 'Send', title: 'Send', disabled: true, onclick: act }, ic('send'));
    var fileIn = h('input', { type: 'file', multiple: true, hidden: true, onchange: function () { addFiles(fileIn.files); fileIn.value = ''; } });
    var lastTyping = 0;
    function refresh() {
      var can = (ta.value.trim() || pend.length) && !uploading;
      sendB.disabled = busy ? false : !can;
      sendB.replaceChildren(ic(busy ? 'stop' : 'send')); sendB.classList.toggle('stop', busy); sendB.title = busy ? 'Stop' : 'Send';
      chips.hidden = !pend.length;
    }
    function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 190) + 'px'; }
    function act() {
      if (busy) { o.onStop && o.onStop(); return; }
      var text = ta.value.trim(); if ((!text && !pend.length) || uploading) return;
      var files = pend.map(function (p) { return p.info; });
      var r = o.onSend(text, files);
      ta.value = ''; pend = []; chips.innerHTML = ''; grow(); refresh();
      return r;
    }
    function addFiles(list) {
      Array.prototype.slice.call(list).forEach(function (f) {
        if (pend.length >= 8) return toast('Max 8 files per message', true);
        if (S.maxMB && f.size > S.maxMB * 1048576) return toast(f.name + ' is larger than ' + S.maxMB + ' MB', true);
        var rec = { info: null }, bar = h('i'), chip = h('div', { class: 'chip' }, ic('file'), h('span', { text: f.name }), h('small', { text: size(f.size) }));
        var x = h('button', { 'aria-label': 'Remove', onclick: function () { pend = pend.filter(function (p) { return p !== rec; }); chip.remove(); refresh(); } }, ic('x')); chip.appendChild(x);
        chip.appendChild(h('div', { class: 'prog', style: 'position:absolute;left:0;right:0;bottom:0;margin:0' }, bar)); chip.style.position = 'relative';
        chips.appendChild(chip); pend.push(rec); uploading++; refresh();
        upload([f], o.scope || 'chat', function (p) { bar.style.width = Math.round(p * 100) + '%'; }).then(function (r) { rec.info = r[0]; uploading--; bar.parentNode.remove(); refresh(); })
          .catch(function (e) { uploading--; pend = pend.filter(function (p) { return p !== rec; }); chip.remove(); refresh(); toast(e.message, true); });
      });
    }
    ta.addEventListener('input', function () { grow(); refresh(); if (o.onTyping && Date.now() - lastTyping > 2200 && ta.value) { lastTyping = Date.now(); o.onTyping(); } });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !isTouch && !e.isComposing) { e.preventDefault(); if (!busy) act(); } });
    ta.addEventListener('paste', function (e) { var fs = e.clipboardData && e.clipboardData.files; if (fs && fs.length) { e.preventDefault(); addFiles(fs); } });
    var box = h('div', { class: 'box' }, h('button', { class: 'ib', title: 'Attach files', 'aria-label': 'Attach', onclick: function () { fileIn.click(); } }, ic('clip')), ta, sendB);
    var el = h('div', { class: 'comp' }, chips, box, fileIn, o.hint ? h('div', { class: 'hint', text: o.hint }) : null);
    return { el: el, ta: ta, addFiles: addFiles, focus: function () { if (!isTouch) ta.focus(); }, setBusy: function (b) { busy = b; refresh(); }, refresh: refresh,
      setText: function (t) { ta.value = t; grow(); refresh(); } };
  }
  function dropzone(el, onFiles) {
    var n = 0;
    el.addEventListener('dragenter', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) { n++; el.classList.add('dragging'); } });
    el.addEventListener('dragleave', function () { n = Math.max(0, n - 1); if (!n) el.classList.remove('dragging'); });
    el.addEventListener('dragover', function (e) { e.preventDefault(); });
    el.addEventListener('drop', function (e) { e.preventDefault(); n = 0; el.classList.remove('dragging'); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); });
    el.appendChild(h('div', { class: 'drop', text: 'Drop files to attach' }));
  }

  /* ───────────── global chat + direct messages ───────────── */
  function fileChips(files) {
    var wrap = h('div', { class: 'chips' });
    (files || []).forEach(function (f) {
      if (f.gone) { wrap.appendChild(h('span', { class: 'chip', text: f.name })); return; }
      var url = A.api + '/files/' + f.id;
      if (/^image\/(png|jpe?g|gif|webp)$/.test(f.mime)) {
        wrap.appendChild(h('img', { class: 'pv', src: url + '?inline=1', alt: f.name, loading: 'lazy', onclick: function () { lightbox(url + '?inline=1'); } }));
      } else wrap.appendChild(h('a', { class: 'chip', href: url, download: f.name }, ic('file'), h('span', { text: f.name }), h('small', { text: size(f.size) })));
    });
    return wrap;
  }
  function viewChat(v) {
    var isG = v.k === 'global', peer = v.peer, base = isG ? '/global' : '/dm/' + peer;
    var msgs = [], seen = {}, more = false, loading = false, typTimer = null, lastDay = '';
    var list = h('div', { class: 'msgs' }), typ = h('div', { class: 'typing' });
    var title = isG ? 'Global chat' : uname(peer);
    var sub = isG ? '' : (S.online[peer] ? 'online' : 'last seen ' + ago((S.byId[peer] || {}).lastSeen));
    var comp = composer({ placeholder: isG ? 'Message everyone…' : 'Message ' + uname(peer) + '…', scope: 'chat', onSend: send, onTyping: function () { api('/typing', { method: 'POST', body: { scope: isG ? 'global' : peer } }).catch(function () {}); } });
    var pane = h('div', { class: 'tt-body' }, list, typ, comp.el);
    dropzone(pane, comp.addFiles);
    main.appendChild(topbar(title, sub)); main.appendChild(pane);
    if (isG) S.unread.global = 0; else S.unread.dm[peer] = 0; paintBadges(); renderPeople();

    function senderOf(m) { return isG ? m.uid : m.from; }
    function msgEl(m, prev) {
      var who = senderOf(m), mine = who === S.me.id;
      var same = prev && senderOf(prev) === who && m.ts - prev.ts < 5 * 60000 && dayLabel(prev.ts) === dayLabel(m.ts);
      var bub = h('div', { class: 'bub' });
      if (!mine && isG && !same) bub.appendChild(h('div', { class: 'who', style: 'color:' + color(uname(who)).replace('42%', '70%'), text: uname(who) }));
      if (m.files && m.files.length) bub.appendChild(fileChips(m.files));
      if (m.text) bub.appendChild(document.createTextNode(m.text));
      bub.appendChild(h('span', { class: 'tm', text: tm(m.ts) }));
      if (mine || S.me.role === 'admin') bub.appendChild(h('button', { class: 'del', title: 'Delete', 'aria-label': 'Delete message', onclick: function () { del(m); } }, ic('trash')));
      return h('div', { class: 'm' + (mine ? ' me' : '') + (same ? ' same' : '') + (m.pending ? ' pend' : ''), 'data-id': m.id }, avatar(who), bub);
    }
    function renderAll(keep) {
      var prevH = list.scrollHeight, prevT = list.scrollTop;
      list.innerHTML = '';
      if (more) list.appendChild(h('button', { class: 'tmore', text: 'Load earlier messages', onclick: older }));
      if (!msgs.length) list.appendChild(h('div', { class: 'sys', text: isG ? 'No messages yet. Say hello to everyone.' : 'No messages yet. Start the conversation with ' + uname(peer) + '.' }));
      var prev = null; lastDay = '';
      msgs.forEach(function (m) {
        if (dayLabel(m.ts) !== lastDay) { lastDay = dayLabel(m.ts); list.appendChild(h('div', { class: 'day', text: lastDay })); }
        list.appendChild(msgEl(m, prev)); prev = m;
      });
      if (keep) list.scrollTop = prevT + (list.scrollHeight - prevH); else toBottom(list);
    }
    function push(m) {
      if (seen[m.id]) return; seen[m.id] = 1;
      var stick = nearBottom(list) || senderOf(m) === S.me.id;
      var prev = msgs[msgs.length - 1]; msgs.push(m);
      var emp = list.querySelector('.sys'); if (emp) emp.remove();
      if (dayLabel(m.ts) !== lastDay) { lastDay = dayLabel(m.ts); list.appendChild(h('div', { class: 'day', text: lastDay })); }
      list.appendChild(msgEl(m, prev)); if (stick) toBottom(list);
    }
    async function first() {
      try { var r = await api(base + '?limit=60'); msgs = r.messages; more = r.more; seen = {}; msgs.forEach(function (m) { seen[m.id] = 1; }); renderAll(); v.resync(); api('/read', { method: 'POST', body: { scope: isG ? 'global' : peer } }); }
      catch (e) { list.appendChild(h('div', { class: 'errbox', text: e.message })); }
      comp.focus();
    }
    async function older() {
      if (loading || !msgs.length) return; loading = true;
      try { var r = await api(base + '?limit=60&before=' + msgs[0].id); r.messages.forEach(function (m) { seen[m.id] = 1; }); msgs = r.messages.concat(msgs); more = r.more; renderAll(true); } catch (e) { toast(e.message, true); }
      loading = false;
    }
    async function send(text, files) {
      var tmp = { id: 'p' + Math.random().toString(36).slice(2), uid: S.me.id, from: S.me.id, to: peer, text: text, ts: Date.now(), files: files.map(function (f) { return { id: f.id, name: f.name, size: f.size, mime: f.mime }; }), pending: true };
      var stick = true; var emp = list.querySelector('.sys'); if (emp) emp.remove();
      var prev = msgs[msgs.length - 1];
      if (dayLabel(tmp.ts) !== lastDay) { lastDay = dayLabel(tmp.ts); list.appendChild(h('div', { class: 'day', text: lastDay })); }
      var el = msgEl(tmp, prev); list.appendChild(el); if (stick) toBottom(list);
      try {
        var m = await api(base, { method: 'POST', body: { text: text, files: files.map(function (f) { return f.id; }) } });
        if (seen[m.id]) el.remove(); else { seen[m.id] = 1; msgs.push(m); var n = msgEl(m, prev); if (el.isConnected) el.replaceWith(n); else list.appendChild(n); }
      } catch (e) { el.remove(); toast(e.message, true); comp.setText(text); }
    }
    function del(m) {
      confirmBox('Delete message?', 'This removes it for everyone.', 'Delete', true).then(function (ok) {
        if (!ok) return;
        api(isG ? '/global/' + m.id : '/dm/' + peer + '/' + m.id, { method: 'DELETE' }).then(function () { gone(m.id); }).catch(function (e) { toast(e.message, true); });
      });
    }
    function gone(id) { var i = msgs.findIndex(function (x) { return x.id === id; }); if (i >= 0) { msgs.splice(i, 1); renderAll(true); } }
    function showTyping(uid) {
      typ.textContent = uname(uid) + ' is typing…'; clearTimeout(typTimer); typTimer = setTimeout(function () { typ.textContent = ''; }, 3200);
    }
    v.on = {
      global: function (m) { push(m); if (m.uid !== S.me.id) api('/read', { method: 'POST', body: { scope: 'global' } }).catch(function () {}); typ.textContent = ''; },
      dm: function (m) { push(m); if (m.from !== S.me.id) api('/read', { method: 'POST', body: { scope: peer } }).catch(function () {}); typ.textContent = ''; },
      del: function (d) { if ((isG && d.scope === 'global') || (!isG && d.scope === peer)) gone(d.id); },
      typing: function (d) { if ((isG && d.scope === 'global') || (!isG && d.scope === peer)) showTyping(d.uid); },
      cleared: function () { msgs = []; seen = {}; more = false; renderAll(); }
    };
    v.resync = function () {
      var last = msgs.filter(function (m) { return typeof m.id === 'number'; }).slice(-1)[0];
      api(base + '?after=' + (last ? last.id : 0)).then(function (r) { r.messages.forEach(push); }).catch(function () {});
    };
    v.cleanup = function () { clearTimeout(typTimer); };
    first();
  }

  /* ───────────── AI assistant ───────────── */
  async function loadModels(force) {
    try {
      var r = await api('/models' + (force ? '?refresh=1' : ''));
      S.models = r.models; S.offline = r.offline || []; S.host = r.host || []; S.engine = r.engine || {}; S.llama = r.llama || {}; S.modelsAt = Date.now(); S.hasProviders = r.hasProviders;
      if (S.view.k === 'ai' && S.view.onModels) S.view.onModels();
    } catch (e) {}
  }
  function allModels() {
    var out = (S.host || []).map(function (t) { return { id: 'host::' + t.key, key: t.key, name: t.label, provider: 'On the host PC – fast, shared by every device', hostm: true, installed: true, free: true, code: t.kind === 'code', note: t.note }; });
    S.models.forEach(function (m) {
      if (m.local) { var lt = ((S.llama || {}).tiers || []).filter(function (t) { return t.alias === m.name || t.alias === m.model; })[0]; out.push(Object.assign({}, m, { name: lt ? lt.label : m.name, provider: 'On the host PC – fast, shared by every device', hostm: true, code: !!lt })); }
      else out.push(m);
    });
    S.offline.forEach(function (t) { if (t.hostOnly) return; var pl = devPlan(t); out.push({ id: 'local::' + t.key, key: t.key, name: t.label, provider: 'On this device (no internet)', device: true, installed: pl.installed, unsupported: pl.unsupported, dtype: pl.dtype, gpu: pl.device === 'webgpu', free: true, code: t.kind === 'code', sizeMB: pl.sizeMB, note: t.note }); });
    return out;
  }
  function modelById(id) { return allModels().filter(function (m) { return m.id === id; })[0]; }
  function pickDefaultModel() {
    var saved = ''; try { saved = localStorage.getItem('tt.model') || ''; } catch (e) {}
    var m = modelById(saved); if (m && m.ok === false) m = null; // its key/provider is failing: choose a working one
    // a model that lives on this phone/PC (llama.cpp) always wins over the small built-in ones once it is downloaded
    var lm0 = allModels().filter(function (x) { return x.hostm && x.id.indexOf('host::') !== 0; })[0];
    if (lm0 && (!m || m.device || m.id.indexOf('host::') === 0)) return lm0.id;
    if (m && !(m.device && !m.installed)) return saved;
    var best = S.models.filter(function (x) { return /gpt-oss-120b/i.test(x.id); }).sort(function (a, b) { return (b.ok ? 1 : 0) - (a.ok ? 1 : 0); })[0]; if (best) return best.id; // strongest at hard coding problems
    var lm = allModels().filter(function (x) { return x.hostm && x.id.indexOf('host::') !== 0; }).sort(function (a, b) { return (b.name.indexOf('Max') >= 0 ? 0 : 1) - (a.name.indexOf('Max') >= 0 ? 0 : 1); })[0]; if (lm) return lm.id;
    var hm = (S.host || []).slice().sort(function (a, b) { return (b.kind === 'code' ? 1 : 0) - (a.kind === 'code' ? 1 : 0) || (b.hostOnly ? 1 : 0) - (a.hostOnly ? 1 : 0); })[0]; if (hm) return 'host::' + hm.key;
    var c = S.models.filter(function (x) { return !x.local; })[0] || S.models[0]; if (c) return c.id;
    var d = allModels().filter(function (x) { return x.device && x.installed; })[0]; return d ? d.id : '';
  }
  /* which build of an on-device model to use: GPU (WebGPU, fast) when the browser has one, else the CPU (WebAssembly) build */
  function detectGpu() {
    S.gpu = { ok: false, f16: false };
    if (!navigator.gpu || !navigator.gpu.requestAdapter) return Promise.resolve();
    return navigator.gpu.requestAdapter().then(function (a) { if (a) { S.gpu = { ok: true, f16: !!(a.features && a.features.has('shader-f16')) }; loadModels(); } }).catch(function () {});
  }
  function devPlan(t) {
    var dts = t.dtypes || {}, g = S.gpu || {}, c = [];
    if (g.ok && g.f16 && dts.q4f16) c.push(['q4f16', 'webgpu']);
    if (g.ok && dts.q4 && !t.gpuOnly) c.push(['q4', 'webgpu']);
    if (!t.gpuOnly && dts.q4) c.push(['q4', 'wasm']);
    if (!c.length) return { unsupported: true, sizeMB: t.sizeMB, installed: false };
    var pick = c.filter(function (x) { return dts[x[0]].installed; })[0] || c[0];
    return { dtype: pick[0], device: pick[1], installed: dts[pick[0]].installed, sizeMB: dts[pick[0]].sizeMB, job: dts[pick[0]].job };
  }
  function killWorker() { if (worker) { try { worker.terminate(); } catch (e) {} worker = null; } }
  function getWorker() {
    if (worker) return worker;
    worker = new Worker(A.api + '/llm-worker.js', { type: 'module' });
    return worker;
  }

  function viewAI(v) {
    var chat = { id: null, title: 'New chat', messages: [], model: '' };
    var model = pickDefaultModel(), streaming = false, ctrl = null, lastSend = null;
    var msgsEl = h('div', { class: 'ai-msgs' }), listEl = h('div', { class: 'ai-items' });
    var aiWrap = h('div', { class: 'ai' });
    var titleEl = h('b', { text: 'New chat' });
    var mbtn = h('button', { class: 'mdl', onclick: function (e) { e.stopPropagation(); togglePick(); } }, h('b', { id: 'mname' }), ic('down'));
    var pickHost = h('div', { class: 'mpick' }, mbtn);
    var comp = composer({ placeholder: 'Ask anything…', scope: 'ai', max: 20000, onSend: sendMsg, onStop: stop, hint: 'AI can make mistakes. Check important information.' });
    dropzone(aiWrap, comp.addFiles);

    var listBtn = h('button', { class: 'ib tt-burger', 'aria-label': 'Chats', onclick: function () { aiWrap.classList.toggle('listopen'); } }, ic('menu'));
    var head = h('div', { class: 'ai-head' }, listBtn, pickHost, h('div', { style: 'flex:1' }), h('button', { class: 'ib', title: 'Refresh model list', 'aria-label': 'Refresh models', onclick: function (e) { var b = e.currentTarget; b.style.opacity = .4; loadModels(true).then(function () { b.style.opacity = 1; toast(S.models.length + ' models available'); paintModel(); }); } }, ic('refresh')));
    var aiMain = h('div', { class: 'ai-main' }, head, msgsEl, comp.el);
    var side2 = h('div', { class: 'ai-list' }, h('button', { class: 'newc', onclick: newChat }, ic('plus'), h('span', { text: 'New chat' })), listEl);
    aiWrap.appendChild(side2); aiWrap.appendChild(aiMain);
    main.appendChild(topbar('AI assistant', null)); var tb = main.firstChild.querySelector('h2'); tb.appendChild(h('small', { text: ' ' })); tb.lastChild.replaceWith(titleEl);
    titleEl.style.fontWeight = '600'; titleEl.style.fontSize = '15px';
    var body = h('div', { class: 'tt-body' }, aiWrap); main.appendChild(body);
    document.addEventListener('click', closePick);
    function closePick(e) { var p = pickHost.querySelector('.mpop'); if (p && (!e || !p.contains(e.target))) p.remove(); }

    function paintModel() {
      var m = modelById(model);
      pickHost.querySelector('#mname').textContent = m ? m.name : (allModels().length ? 'Choose a model' : 'No models yet');
    }
    function togglePick() {
      var ex = pickHost.querySelector('.mpop'); if (ex) { ex.remove(); return; }
      var q = h('input', { placeholder: 'Search models…', 'aria-label': 'Search models' }), ml = h('div', { class: 'ml' });
      var pop = h('div', { class: 'mpop', onclick: function (e) { e.stopPropagation(); } }, h('div', { class: 'q' }, q), ml);
      function draw() {
        ml.innerHTML = ''; var f = q.value.trim().toLowerCase(), last = '', n = 0;
        allModels().filter(function (m) { return !f || (m.name + ' ' + m.provider).toLowerCase().indexOf(f) >= 0; }).forEach(function (m) {
          if (m.provider !== last) { ml.appendChild(h('div', { class: 'grp', text: m.provider })); last = m.provider; }
          var dis = m.device && !m.installed, pc = dl[m.key + ':' + m.dtype];
          ml.appendChild(h('button', { class: 'mopt' + (m.id === model ? ' on' : ''), title: m.note || '', onclick: function () { if (m.unsupported) return fetchDevice(m); if (dis) { if (pc === undefined) fetchDevice(m); return; } setModel(m.id); pop.remove(); } },
            h('span', { text: m.name }), m.code ? h('span', { class: 'tag code', text: 'CODE' }) : null, m.free ? h('span', { class: 'tag free', text: 'FREE' }) : null, m.vision ? h('span', { class: 'tag', text: 'VISION' }) : null,
            m.hostm ? h('span', { class: 'tag host', text: 'HOST · FAST' }) : null, m.device ? h('span', { class: 'tag dev', text: m.unsupported ? 'NEEDS GPU BROWSER' : dis ? (pc !== undefined ? 'DOWNLOADING ' + pc + '%' : 'GET · ' + m.sizeMB + ' MB') : (m.gpu ? 'OFFLINE · GPU' : 'OFFLINE') }) : null)); n++;
        });
        if (!n) ml.appendChild(h('div', { class: 'sys', style: 'margin:16px', text: S.models.length ? 'No match.' : 'No AI providers are connected yet. ' + 'Add one in ' + (S.me.role === 'admin' ? 'Admin' : 'Settings') + ' → AI providers.' }));
      }
      q.addEventListener('input', draw); draw(); repaintPick = function () { if (pop.isConnected) draw(); }; pickHost.appendChild(pop); setTimeout(function () { q.focus(); }, 20);
    }
    var dl = {}, repaintPick = null;
    var dlPaint = null;
    function repaintAll() { if (repaintPick) repaintPick(); if (dlPaint) dlPaint(); }
    async function fetchDevice(m) {
      if (m.unsupported) return toast(m.name + ' needs a GPU-enabled browser (WebGPU with FP16): Chrome or Edge on a recent PC or phone, opened as http://localhost or https. On a plain http://192.168… address browsers switch WebGPU off.', true);
      var ok = await confirmBox('Download ' + m.name + '?', 'About ' + m.sizeMB + ' MB, one time (needs internet now). After that it runs fully offline on this device.', 'Download');
      if (!ok) return;
      try { await api('/offline/' + m.key + '/download', { method: 'POST', body: { dtype: m.dtype } }); } catch (e) { return toast(e.message, true); }
      dl[m.key + ':' + m.dtype] = 0; repaintAll(); toast('Downloading ' + m.name + '…');
      (function poll() {
        api('/offline').then(function (r) {
          var t0 = r.offline.filter(function (k) { return k.key === m.key; })[0]; if (!t0) return;
          S.offline = r.offline; var t = { installed: t0.dtypes[m.dtype].installed, job: t0.dtypes[m.dtype].job };
          if (t.installed) { delete dl[m.key + ':' + m.dtype]; toast(m.name + ' is ready.'); loadModels().then(function () { setModel(m.id); repaintAll(); }); return; }
          if (t.job.state === 'error') { delete dl[m.key + ':' + m.dtype]; repaintAll(); return toast('Download failed: ' + t.job.error, true); }
          dl[m.key + ':' + m.dtype] = t.job.total ? Math.min(99, Math.round(t.job.done / t.job.total * 100)) : 0; repaintAll(); setTimeout(poll, 1200);
        }).catch(function () { setTimeout(poll, 3000); });
      })();
    }
    function setModel(id) {
      model = id; try { localStorage.setItem('tt.model', id); } catch (e) {} paintModel();
      if (chat.id) api('/chats/' + chat.id, { method: 'PATCH', body: { model: id } }).catch(function () {});
    }
    v.onModels = function () { if (!modelById(model) || (modelById(model).device && !modelById(model).installed)) model = pickDefaultModel(); paintModel(); };

    function paintList() {
      listEl.innerHTML = '';
      S.chats.forEach(function (c) {
        listEl.appendChild(h('div', { class: 'ai-it' + (c.id === chat.id ? ' on' : ''), onclick: function () { open(c.id); aiWrap.classList.remove('listopen'); } },
          h('span', { text: c.title }),
          h('button', { class: 'ib', title: 'Rename', 'aria-label': 'Rename chat', onclick: function (e) { e.stopPropagation(); rename(c); } }, ic('edit')),
          h('button', { class: 'ib', title: 'Delete', 'aria-label': 'Delete chat', onclick: function (e) { e.stopPropagation(); remove(c); } }, ic('trash'))));
      });
      if (!S.chats.length) listEl.appendChild(h('div', { class: 'note', style: 'padding:10px', text: 'Your conversations appear here.' }));
    }
    async function loadChats() { try { S.chats = (await api('/chats')).chats; paintList(); } catch (e) {} }
    async function rename(c) { var t = await promptBox('Rename chat', 'Title', { value: c.title }); if (t && t.trim()) { await api('/chats/' + c.id, { method: 'PATCH', body: { title: t } }).catch(function () {}); c.title = t.trim().slice(0, 80); if (chat.id === c.id) titleEl.textContent = c.title; paintList(); } }
    async function remove(c) {
      if (!(await confirmBox('Delete chat?', '"' + c.title + '" will be removed permanently.', 'Delete', true))) return;
      await api('/chats/' + c.id, { method: 'DELETE' }).catch(function () {}); S.chats = S.chats.filter(function (x) { return x.id !== c.id; });
      if (chat.id === c.id) newChat(); else paintList();
    }
    function newChat() { if (streaming) return; chat = { id: null, title: 'New chat', messages: [], model: '' }; titleEl.textContent = 'New chat'; paintList(); drawMsgs(); comp.focus(); aiWrap.classList.remove('listopen'); }
    async function open(id) {
      if (streaming) return;
      try { var c = await api('/chats/' + id); chat = c; if (c.model && modelById(c.model) && !(modelById(c.model).device && !modelById(c.model).installed)) { model = c.model; paintModel(); } titleEl.textContent = c.title; paintList(); drawMsgs(); }
      catch (e) { toast(e.message, true); }
    }

    function userRow(m) {
      return h('div', { class: 'ai-row u' }, h('div', { class: 'ai-in' }, avatar(S.me.id), h('div', { class: 'col' },
        m.files && m.files.length ? fileChips(m.files) : null, m.content ? h('div', { class: 'bubu', text: m.content }) : null)));
    }
    function asstRow(m, last) {
      var body = h('div', { class: 'md' }); body.innerHTML = md(m.content || '');
      var mn = m.model ? (modelById(m.model) || {}).name : '';
      var acts = h('div', { class: 'acts' },
        h('button', { class: 'ib', title: 'Copy', 'aria-label': 'Copy answer', onclick: function (e) { var b = e.currentTarget; copyText(m.content).then(function () { toast('Copied'); }); } }, ic('copy')),
        last ? h('button', { class: 'ib', title: 'Regenerate', 'aria-label': 'Regenerate', onclick: regenerate }, ic('redo')) : null,
        mn ? h('span', { class: 'note', style: 'align-self:center;margin-left:6px', text: mn + (m.stopped ? ' · stopped' : '') }) : null);
      return h('div', { class: 'ai-row a' }, h('div', { class: 'ai-in' }, avatar('', 'AI'), h('div', { class: 'col' }, body, acts)));
    }
    var engBusy = false, llBusy = false, llPoll = false, llWant = false; // llWant: user asked for the phone model, finish the whole chain
    function pollLlama() {
      if (llPoll) return; llPoll = true;
      (function tick() {
        api('/llama').then(function (r) {
          var was = S.llama || {}; S.llama = r.llama; var l = r.llama;
          var busy = (l.binJob && l.binJob.state === 'running') || l.starting || (l.tiers || []).some(function (t) { return t.job && t.job.state === 'running'; });
          if (l.running && !was.running) loadModels(true).then(function () { var d = pickDefaultModel(); if (d) { var mm = modelById(d); if (mm && mm.hostm) setModel(d); } toast('The phone AI is ready.'); });
          if (l.binJob && l.binJob.state === 'error') { llBusy = false; toast(l.binJob.error, true); }
          if (l.found) llBusy = false;
          // one tap does everything: engine installed -> download the phone model -> start it -> select it
          if (llWant && l.found) { var pt = (l.tiers || [])[0]; if (pt && !pt.installed && !(pt.job && pt.job.state === 'running') && !(pt.job && pt.job.state === 'error')) { api('/admin/llama/download', { method: 'POST', body: { key: pt.key } }).catch(function (e) { toast(e.message, true); }); busy = true; } }
          if (llWant && (l.running || l.error || (l.tiers || []).some(function (t) { return t.job && t.job.state === 'error'; }))) llWant = false;
          if (llWant) busy = true;
          if (dlPaint) dlPaint();
          if (busy) setTimeout(tick, 1500); else llPoll = false;
        }).catch(function () { setTimeout(tick, 3000); });
      })();
    }
    async function enableLlama() { llBusy = true; llWant = true; if (dlPaint) dlPaint(); try { await api('/admin/llama/install-binary', { method: 'POST', body: {} }); } catch (e) { llBusy = false; if (dlPaint) dlPaint(); return toast(e.message, true); } toast('Installing llama.cpp…'); pollLlama(); }
    async function llInstall(t) {
      var ok = await confirmBox('Download ' + t.label + '?', 'About ' + (t.sizeMB / 1000).toFixed(1) + ' GB, one time (needs internet; if the connection drops press Install again to resume). Needs about ' + t.minRamGB + ' GB of free RAM to run.', 'Download');
      if (!ok) return;
      llWant = true;
      try { await api('/admin/llama/download', { method: 'POST', body: { key: t.key } }); } catch (e) { llWant = false; return toast(e.message, true); }
      pollLlama();
    }
    async function enableEngine() {
      if (engBusy) return; engBusy = true; if (dlPaint) dlPaint();
      try { await api('/admin/host/install', { method: 'POST', body: {} }); } catch (e) { engBusy = false; if (dlPaint) dlPaint(); return toast(e.message, true); }
      toast('Installing the fast engine on the host PC…');
      (function poll() {
        api('/host').then(function (r) {
          S.engine = r.engine; S.host = r.host;
          if (r.engine.installed) { engBusy = false; toast('Fast mode is on – models now run on the host PC.'); loadModels().then(function () { if (!modelById(model) || !/^host::/.test(model)) { var d = pickDefaultModel(); if (/^host::/.test(d)) setModel(d); } if (dlPaint) dlPaint(); }); return; }
          if (r.engine.job.state === 'error') { engBusy = false; if (dlPaint) dlPaint(); return toast(r.engine.job.error, true); }
          setTimeout(poll, 1500);
        }).catch(function () { setTimeout(poll, 3000); });
      })();
    }
    function dlBox() {
      var box = h('div', { class: 'dlbox' });
      function paint() {
        box.innerHTML = '';
        var eng = S.engine || {}, rows = [];
        var ll = S.llama || {};
        if (ll.termux || ll.found) {
          var admin2 = true; // every member may install models
          if (!ll.found) {
            rows.push(h('div', { class: 'dlrow' }, h('div', { class: 'dlt' }, h('b', { text: ((ll.tiers || [])[0] || {}).label || 'Titan Smart' }), h('small', { text: 'Runs on this phone\'s own processor, no internet needed after install. One tap installs the engine and the ' + ((((ll.tiers || [])[0] || {}).sizeMB || 6589) / 1000).toFixed(1) + ' GB model, starts it and selects it.' })),
              admin2 ? h('button', { class: 'btn sm', disabled: llBusy, text: llBusy ? (ll.binJob && ll.binJob.state === 'running' ? 'Installing…' : 'Working…') : 'Install', onclick: enableLlama }) : h('span', { class: 'note', text: 'Ask the admin' })));
          } else {
            (ll.tiers || []).forEach(function (t) {
              var j = t.job || {}, pc2 = j.state === 'running' ? (j.total ? Math.min(99, Math.round(j.done / j.total * 100)) : 0) : undefined;
              var btn = t.installed ? (ll.starting && ll.model === t.key ? h('span', { class: 'note', text: 'Loading into RAM…' }) : (ll.running && ll.model === t.key ? h('span', { class: 'pill ok', text: 'RUNNING' }) : (admin2 ? h('button', { class: 'btn sm', text: 'Start', onclick: function () { api('/admin/llama/start', { method: 'POST', body: { key: t.key } }).then(function () { pollLlama(); }).catch(function (e) { toast(e.message, true); }); } }) : null)))
                : (admin2 ? h('button', { class: 'btn sm', disabled: pc2 !== undefined, text: pc2 !== undefined ? 'Downloading ' + pc2 + '%' : 'Install · ' + (t.sizeMB / 1000).toFixed(1) + ' GB', onclick: function () { llInstall(t); } }) : h('span', { class: 'note', text: 'Ask the admin' }));
              rows.push(h('div', { class: 'dlrow' }, h('div', { class: 'dlt' }, h('b', { text: t.label }), h('small', { text: t.note + (j.state === 'error' ? ' – ' + j.error : '') })), btn));
            });
            if (ll.error) rows.push(h('div', { class: 'note er', text: ll.error }));
          }
        }
        var todo = allModels().filter(function (m) { return m.device && !m.installed && !eng.installed; }).sort(function (a, b) { return (a.unsupported ? 1 : 0) - (b.unsupported ? 1 : 0); });
        todo.forEach(function (m) {
          var pc = dl[m.key + ':' + m.dtype];
          rows.push(h('div', { class: 'dlrow' }, h('div', { class: 'dlt' }, h('b', { text: m.name }), h('small', { text: (m.note || '') + ' (runs in this browser)' })),
            h('button', { class: 'btn sm', disabled: pc !== undefined, text: m.unsupported ? 'Needs GPU browser' : pc !== undefined ? 'Downloading ' + pc + '%' : 'Install · ' + m.sizeMB + ' MB', onclick: function () { fetchDevice(m); } })));
        });
        if (!rows.length) return;
        // highlight the one model to download first: the phone/PC engine model if available, else the host model, else the browser coder
        var rec = rows.filter(function (r) { return /Titan Smart/.test(r.textContent) && r.querySelector('button'); })[0]
          || rows.filter(function (r) { return /Titan Smart/.test(r.textContent); })[0];
        if (rec) { rec.classList.add('rec'); var tb = rec.querySelector('.dlt b'); if (tb) tb.appendChild(h('span', { class: 'recb', text: 'DOWNLOAD THIS' })); rec.querySelector('.dlt').appendChild(h('small', { class: 'recn', text: 'Best for this device. Downloads once, stays on the device and is used automatically every time.' })); rows.splice(rows.indexOf(rec), 1); rows.unshift(rec); }
        box.appendChild(h('div', { class: 'dlh', text: 'Install AI models (work with no internet afterwards)' }));
        rows.forEach(function (r) { box.appendChild(r); });
      }
      paint(); dlPaint = function () { if (box.isConnected) paint(); };
      return box;
    }
    function drawMsgs() {
      msgsEl.innerHTML = '';
      if (!chat.messages.length) {
        var noModels = !allModels().length;
        msgsEl.appendChild(h('div', { class: 'ai-empty' }, h('h3', { text: 'How can I help, ' + S.me.name + '?' }),
          h('p', { text: noModels ? 'No AI models are connected yet.' + ' Add an API key in ' + (S.me.role === 'admin' ? 'Admin' : 'Settings') + ' → AI providers.' : 'Pick a model above and start typing. You can switch models any time.' }),
          dlBox(),
          h('div', { class: 'sug' }, ['Explain recursion with a simple example', 'Write a Python function to check for palindromes', 'Give me a 5-step study plan for data structures', 'Summarise the key ideas of dynamic programming'].map(function (t) {
            return h('button', { text: t, onclick: function () { comp.setText(t); comp.focus(); } });
          }))));
        return;
      }
      chat.messages.forEach(function (m, i) { msgsEl.appendChild(m.role === 'user' ? userRow(m) : asstRow(m, i === chat.messages.length - 1)); });
      toBottom(msgsEl);
    }

    async function ensureChat() {
      if (chat.id) return;
      var c = await api('/chats', { method: 'POST', body: { model: model } });
      chat.id = c.id; S.chats.unshift({ id: c.id, title: 'New chat', model: model, updatedAt: Date.now() }); paintList();
    }
    function sendMsg(text, files) { return run({ text: text, files: files, regenerate: false }); }
    function regenerate() {
      if (streaming) return;
      while (chat.messages.length && chat.messages[chat.messages.length - 1].role === 'assistant') chat.messages.pop();
      return run({ text: '', files: [], regenerate: true });
    }
    function stop() { if (ctrl) ctrl.abort(); if (worker && streaming) worker.postMessage({ type: 'stop' }); }
    function setStream(b) { streaming = b; comp.setBusy(b); }

    async function run(o) {
      var m = modelById(model);
      if (!m) { toast('Choose a model first', true); if (!o.regenerate) comp.setText(o.text); return; }
      if (m.device && !m.installed) { toast('That on-device model is not installed yet.', true); return; }
      try { await ensureChat(); } catch (e) { toast(e.message, true); return; }
      var urow = null;
      if (!o.regenerate) {
        var um = { role: 'user', content: o.text, files: o.files.map(function (f) { return { id: f.id, name: f.name, size: f.size, mime: f.mime }; }) };
        chat.messages.push(um);
      }
      drawMsgs();
      var empty = msgsEl.querySelector('.ai-empty'); if (empty) empty.remove();
      var body = h('div', { class: 'md cursor' }), status = h('div', { class: 'note' });
      var row = h('div', { class: 'ai-row a' }, h('div', { class: 'ai-in' }, avatar('', 'AI'), h('div', { class: 'col' }, body, status)));
      msgsEl.appendChild(row); toBottom(msgsEl);
      setStream(true);
      var acc = '', raf = 0;
      function paint() { raf = 0; var st = nearBottom(msgsEl); body.innerHTML = md(acc); if (st) toBottom(msgsEl); }
      function onTok(t) { acc += t; if (!raf) raf = requestAnimationFrame(paint); }
      function finish(extra) {
        if (raf) cancelAnimationFrame(raf); body.classList.remove('cursor'); status.textContent = '';
        if (acc) { chat.messages.push({ role: 'assistant', content: acc, model: model, stopped: extra && extra.stopped }); }
        drawMsgs(); setStream(false); ctrl = null;
      }
      function fail(msg, partial) {
        if (raf) cancelAnimationFrame(raf); body.classList.remove('cursor');
        if (acc) chat.messages.push({ role: 'assistant', content: acc, model: model });
        drawMsgs(); msgsEl.appendChild(h('div', { class: 'ai-row' }, h('div', { class: 'ai-in' }, h('div', { style: 'width:30px' }), h('div', { class: 'col' }, h('div', { class: 'errbox', text: msg })))));
        toBottom(msgsEl); setStream(false); ctrl = null; if (!o.regenerate && !acc) { /* keep user message; allow retry via regenerate */ chat.messages.length && chat.messages[chat.messages.length - 1].role === 'user' && null; }
      }
      if (m.device) return runLocal(m, o, body, status, onTok, finish, fail, function () { return acc; });
      ctrl = new AbortController();
      try {
        var res = await fetch(A.api + '/chats/' + chat.id + '/send', { method: 'POST', credentials: 'same-origin', signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ text: o.text, files: o.files.map(function (f) { return f.id; }), model: model, regenerate: o.regenerate }) });
        if (res.status === 401) { onLocked(); return; }
        if (!res.ok) { var j = {}; try { j = await res.json(); } catch (e) {} if (!o.regenerate) chat.messages.pop(); fail(j.error || 'Request failed (' + res.status + ')'); if (!o.regenerate) comp.setText(o.text); return; }
        var rd = res.body.getReader(), dec = new TextDecoder(), buf = '', done = false;
        status.textContent = 'Thinking…'; var thinkN = 0, t0think = Date.now();
        while (true) {
          var r = await rd.read(); if (r.done) break;
          buf += dec.decode(r.value, { stream: true }); var ix;
          while ((ix = buf.indexOf('\n')) >= 0) {
            var line = buf.slice(0, ix); buf = buf.slice(ix + 1); if (!line.trim()) continue;
            var ev; try { ev = JSON.parse(line); } catch (e) { continue; }
            if (ev.t === 'start') { if (ev.title && ev.title !== chat.title) { chat.title = ev.title; titleEl.textContent = ev.title; var li = S.chats.filter(function (c) { return c.id === chat.id; })[0]; if (li) { li.title = ev.title; paintList(); } } }
            else if (ev.t === 'q' && ev.n < 0) { thinkN = (thinkN || 0) + 1; status.textContent = 'Thinking step by step… (' + Math.round((Date.now() - t0think) / 1000) + ' s)'; }
            else if (ev.t === 'q') { status.textContent = ev.wait ? 'API limit reached – retrying in ' + ev.n + ' s…' : 'Waiting for ' + (ev.n - 1) + ' other request' + (ev.n > 2 ? 's' : '') + ' on the host…'; }
            else if (ev.t === 'd') { status.textContent = ''; onTok(ev.v); }
            else if (ev.t === 'err') { fail(ev.error); done = true; }
            else if (ev.t === 'done') { finish(); done = true; }
          }
        }
        if (!done) finish();
      } catch (e) {
        if (e.name === 'AbortError') finish({ stopped: true }); else fail(e.message || 'Connection lost');
      }
    }

    function runLocal(m, o, body, status, onTok, finish, fail, getAcc, retried) {
      var key = m.id.slice(7), tier = S.offline.filter(function (t) { return t.key === key; })[0], plan = devPlan(tier);
      if (plan.unsupported) return fail(tier.label + ' needs a browser with WebGPU. Pick another model.');
      var hist = [{ role: 'system', content: tier.system || 'You are Titan, a friendly and concise assistant running fully offline on the user\'s own device. Answer clearly. Use short code blocks when helpful.' }];
      var msgs = chat.messages.slice(); if (o.regenerate) { /* last is user */ }
      msgs.slice(-9).forEach(function (x) { hist.push({ role: x.role === 'assistant' ? 'assistant' : 'user', content: x.content || '' }); });
      var userText = o.regenerate ? null : o.text, started = false, finished = false;
      status.textContent = 'Loading on-device model' + (plan.device === 'webgpu' ? ' (GPU)' : '') + '…';
      var w;
      try { w = getWorker(); } catch (e) { return fail('This browser cannot run on-device models (module workers unavailable).'); }
      function cleanup() { w.removeEventListener('message', onmsg); w.removeEventListener('error', onerr); }
      async function save(stopped) {
        var arr = [];
        if (!o.regenerate) arr.push({ role: 'user', content: o.text });
        if (getAcc()) arr.push({ role: 'assistant', content: getAcc(), stopped: !!stopped });
        if (o.regenerate) await api('/chats/' + chat.id + '/trim', { method: 'POST', body: {} }).catch(function () {});
        if (arr.length) try { var r = await api('/chats/' + chat.id + '/append', { method: 'POST', body: { messages: arr, model: model } }); if (r.title) { chat.title = r.title; titleEl.textContent = r.title; var li = S.chats.filter(function (c) { return c.id === chat.id; })[0]; if (li) li.title = r.title; paintList(); } } catch (e) {}
      }
      function onmsg(e) {
        var d = e.data;
        if (d.type === 'load') { var pc = d.total ? Math.round(d.loaded / d.total * 100) : 0; status.textContent = 'Loading on-device model' + (plan.device === 'webgpu' ? ' (GPU)' : '') + '… ' + pc + '%'; }
        else if (d.type === 'tok') { if (!started) { started = true; status.textContent = ''; } onTok(d.text); }
        else if (d.type === 'done') { if (finished) return; finished = true; cleanup(); var stp = false; save(false).then(function () { finish(); }); }
        else if (d.type === 'error') {
          if (finished) return; finished = true; cleanup();
          if ((d.gpu || d.restart) && !started && !retried && plan.device === 'webgpu') { // GPU not usable here: fall back to the CPU build once
            var cpu = tier.dtypes && tier.dtypes.q4 && tier.dtypes.q4.installed && !tier.gpuOnly;
            S.gpu = { ok: false, f16: false }; killWorker();
            if (cpu) { status.textContent = 'GPU not available – switching to CPU…'; return runLocal(m, o, body, status, onTok, finish, fail, getAcc, true); }
            return fail('The GPU could not run this model (' + d.error + '). Install the CPU build or pick another model.');
          }
          fail('On-device model error: ' + d.error);
        }
      }
      function onerr(e) { if (finished) return; finished = true; cleanup(); fail('The on-device model could not start (' + (e.message || 'worker error') + ').'); }
      w.addEventListener('message', onmsg); w.addEventListener('error', onerr);
      ctrl = { abort: function () { w.postMessage({ type: 'stop' }); } };
      w.postMessage({ type: 'gen', repo: tier.repo, dtype: plan.dtype, device: plan.device, messages: hist, max: tier.max || 700, temp: tier.temp || 0, rep: tier.rep || 0 });
    }

    v.cleanup = function () { document.removeEventListener('click', closePick); if (streaming) stop(); };
    v.resync = function () {};
    paintModel(); drawMsgs(); loadChats(); comp.focus();
    if (!S.models.length) loadModels().then(function () { if (!modelById(model)) model = pickDefaultModel(); paintModel(); drawMsgs(); });
  }

  /* ───────────── files ───────────── */
  function viewFiles(v) {
    var wrap = h('div', { class: 'fwrap' }), listEl = h('div'), up = h('div', { class: 'dz' }, h('div', { text: 'Drop files here or click to upload' }), h('div', { class: 'note', text: 'Everyone in Titans can download shared files. Up to ' + (S.maxMB || 100) + ' MB each.' }));
    var inp = h('input', { type: 'file', multiple: true, hidden: true });
    var progHost = h('div');
    up.addEventListener('click', function () { inp.click(); });
    inp.addEventListener('change', function () { doUpload(inp.files); inp.value = ''; });
    function doUpload(list) {
      Array.prototype.slice.call(list).forEach(function (f) {
        if (S.maxMB && f.size > S.maxMB * 1048576) return toast(f.name + ' is larger than ' + S.maxMB + ' MB', true);
        var bar = h('i'), row = h('div', { class: 'frow' }, h('div', { class: 'fi' }, ic('file')), h('div', { class: 'fn' }, h('b', { text: f.name }), h('small', { text: 'Uploading…' }), h('div', { class: 'prog' }, bar)));
        progHost.appendChild(row);
        upload([f], 'drive', function (p) { bar.style.width = Math.round(p * 100) + '%'; }).then(function () { row.remove(); toast('Uploaded ' + f.name); load(); }).catch(function (e) { row.remove(); toast(e.message, true); });
      });
    }
    function icon(f) { return /^image\/(png|jpe?g|gif|webp)$/.test(f.mime) ? h('img', { src: A.api + '/files/' + f.id + '?inline=1', alt: '', loading: 'lazy' }) : ic('file'); }
    async function load() {
      try {
        var r = await api('/files'); listEl.innerHTML = '';
        if (!r.files.length) listEl.appendChild(h('div', { class: 'sys', text: 'No files yet. Upload the first one.' }));
        r.files.forEach(function (f) {
          var canDel = f.mine || S.me.role === 'admin', img = /^image\/(png|jpe?g|gif|webp)$/.test(f.mime);
          listEl.appendChild(h('div', { class: 'frow' }, h('div', { class: 'fi', style: img ? 'cursor:zoom-in' : '', onclick: img ? function () { lightbox(A.api + '/files/' + f.id + '?inline=1'); } : null }, icon(f)),
            h('div', { class: 'fn' }, h('b', { text: f.name }), h('small', { text: size(f.size) + ' · ' + f.by + ' · ' + ago(f.ts) })),
            h('a', { class: 'ib', href: A.api + '/files/' + f.id, download: f.name, title: 'Download', 'aria-label': 'Download ' + f.name }, ic('dl')),
            canDel ? h('button', { class: 'ib dng', title: 'Delete', 'aria-label': 'Delete ' + f.name, onclick: function () { confirmBox('Delete file?', f.name, 'Delete', true).then(function (ok) { if (ok) api('/files/' + f.id, { method: 'DELETE' }).then(load).catch(function (e) { toast(e.message, true); }); }); } }, ic('trash')) : null));
        });
      } catch (e) { listEl.appendChild(h('div', { class: 'errbox', text: e.message })); }
    }
    wrap.appendChild(up); wrap.appendChild(inp); wrap.appendChild(progHost); wrap.appendChild(listEl);
    var body = h('div', { class: 'tt-body' }, wrap); dropzone(body, doUpload);
    main.appendChild(topbar('Files')); main.appendChild(body);
    v.on = { files: load }; v.resync = load; load();
  }

  /* ───────────── admin ───────────── */
  function viewAdmin(v) {
    var isAdm = S.me.role === 'admin';
    v.tab = v.tab || (isAdm ? 'users' : 'providers');
    if (!isAdm && v.tab === 'users') v.tab = 'providers';
    var content = h('div'), tabs = h('div', { class: 'tabs' });
    var wrap = h('div', { class: 'adm' }, tabs, content);
    main.appendChild(topbar(isAdm ? 'Admin' : 'Settings')); main.appendChild(h('div', { class: 'tt-body' }, wrap));
    var timers = [];
    v.cleanup = function () { timers.forEach(clearInterval); };
    function drawTabs() {
      tabs.innerHTML = '';
      (isAdm ? [['users', 'Users']] : []).concat([['providers', 'AI providers']], (S.offline || []).length ? [['device', 'On-device models']] : [], [['settings', 'Settings']]).forEach(function (t) {
        tabs.appendChild(h('button', { class: v.tab === t[0] ? 'on' : '', text: t[1], onclick: function () { v.tab = t[0]; show(); } }));
      });
    }
    function show() { timers.forEach(clearInterval); timers = []; drawTabs(); content.innerHTML = ''; ({ users: tabUsers, providers: tabProviders, device: tabDevice, settings: tabSettings })[v.tab](); }

    function tabUsers() {
      var un = h('input', { placeholder: 'username', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'New username' }), pw = h('input', { placeholder: 'password (min 4)', type: 'password', autocomplete: 'new-password', 'aria-label': 'New password' });
      var role = h('select', { 'aria-label': 'Role' }, h('option', { value: 'user', text: 'Member' }), h('option', { value: 'admin', text: 'Admin' }));
      var tb = h('tbody'), err = h('div', { class: 'note er' });
      var addB = h('button', { class: 'btn', text: 'Add user', onclick: async function () {
        err.textContent = ''; addB.disabled = true;
        try { await api('/admin/users', { method: 'POST', body: { username: un.value, password: pw.value, role: role.value } }); un.value = ''; pw.value = ''; toast('User added'); await load(); }
        catch (e) { err.textContent = e.message; } addB.disabled = false;
      } });
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Add a user' }), h('p', { class: 'sub', text: 'Only people you add here can sign in to Todays Titans. There is no public sign-up.' }),
        h('div', { class: 'frm' }, h('label', null, 'Username', un), h('label', null, 'Password', pw), h('label', { style: 'max-width:150px;min-width:120px' }, 'Role', role), addB), err));
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Members' }), h('div', { style: 'overflow:auto' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', { text: 'User' }), h('th', { text: 'Role' }), h('th', { text: 'Status' }), h('th', { text: 'Last seen' }), h('th'))), tb))));
      async function load() {
        var r = await api('/admin/users'); tb.innerHTML = '';
        r.users.forEach(function (u) {
          var me = u.id === S.me.id;
          tb.appendChild(h('tr', null, h('td', null, h('b', { text: u.name }), h('div', { class: 'note', text: u.username })),
            h('td', null, h('span', { class: 'pill ' + (u.role === 'admin' ? 'ad' : ''), text: u.role === 'admin' ? 'ADMIN' : 'MEMBER' })),
            h('td', null, h('span', { class: 'pill ' + (u.active ? 'ok' : 'off'), text: u.active ? (u.online ? 'ONLINE' : 'ACTIVE') : 'DISABLED' })),
            h('td', { class: 'note', text: u.online ? 'now' : ago(u.lastSeen) }),
            h('td', null, h('div', { class: 'act' },
              h('button', { class: 'btn gh sm', text: 'Reset password', onclick: async function () { var p = await promptBox('New password for ' + u.name, 'New password', { type: 'password', ok: 'Set password' }); if (p == null) return; try { await api('/admin/users/' + u.id, { method: 'PATCH', body: { password: p } }); toast('Password updated'); } catch (e) { toast(e.message, true); } } }),
              !me ? h('button', { class: 'btn gh sm', text: u.active ? 'Disable' : 'Enable', onclick: async function () { try { await api('/admin/users/' + u.id, { method: 'PATCH', body: { active: !u.active } }); load(); } catch (e) { toast(e.message, true); } } }) : null,
              !me ? h('button', { class: 'btn gh sm', text: u.role === 'admin' ? 'Make member' : 'Make admin', onclick: async function () { try { await api('/admin/users/' + u.id, { method: 'PATCH', body: { role: u.role === 'admin' ? 'user' : 'admin' } }); load(); } catch (e) { toast(e.message, true); } } }) : null,
              !me ? h('button', { class: 'btn dg sm', text: 'Delete', onclick: async function () { if (!(await confirmBox('Delete ' + u.name + '?', 'Their account, AI chats and direct messages are removed permanently.', 'Delete', true))) return; try { await api('/admin/users/' + u.id, { method: 'DELETE' }); load(); } catch (e) { toast(e.message, true); } } }) : null))));
        });
      }
      v.on = { users: load }; load().catch(function (e) { err.textContent = e.message; });
    }

    function tabProviders() {
      var presets = {}, list = h('div'), err = h('div', { class: 'note er' });
      var sel = h('select', { 'aria-label': 'Provider' }), nm = h('input', { placeholder: 'Display name (optional)' }), url = h('input', { placeholder: 'https://…/v1', spellcheck: 'false', autocapitalize: 'off' }), key = h('input', { type: 'password', placeholder: 'API key', autocomplete: 'new-password', spellcheck: 'false' });
      var addB = h('button', { class: 'btn', text: 'Add key' });
      key.setAttribute('placeholder', 'Paste any API key (Groq, OpenAI, Gemini, Anthropic, OpenRouter…)');
      async function addKey() {
        if (!key.value.trim()) { err.textContent = 'Paste an API key first.'; return; }
        err.textContent = ''; addB.disabled = true; addB.textContent = 'Detecting…';
        try { var r = await api('/admin/providers', { method: 'POST', body: { preset: 'auto', key: key.value.trim() } }); key.value = ''; toast((r.detected || 'Provider') + ' key added – its models are now in the chatbot'); loadModels(true); load(); }
        catch (e) { err.textContent = e.message; }
        addB.disabled = false; addB.textContent = 'Add key';
      }
      addB.addEventListener('click', addKey);
      key.addEventListener('keydown', function (e) { if (e.key === 'Enter') addKey(); });
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Add an API key' }),
        h('p', { class: 'sub', text: 'Just paste the key. The site works out which company it belongs to and loads its models for everyone.' }),
        h('p', { class: 'sub' }, h('b', { text: 'Best for hard LeetCode: ' }), 'a free Groq key from console.groq.com/keys, then pick GPT OSS 120B in the chatbot.'),
        h('div', { class: 'frm' }, h('label', { style: 'flex:3' }, 'API key', key), addB), err,
        h('p', { class: 'note', style: 'margin:10px 0 0', text: 'Keys are stored on the server only and are never sent to browsers.' })));
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Your API keys' }), list));
      async function load() {
        var r = await api('/admin/providers'); presets = r.presets;
        if (false) { Object.keys(presets).forEach(function (k) { sel.appendChild(h('option', { value: k, text: presets[k].name })); }); sel.value = 'groq'; url.value = presets.groq.baseUrl; }
        list.innerHTML = '';
        if (!r.providers.length) list.appendChild(h('div', { class: 'note', text: 'Nothing connected yet.' }));
        r.providers.forEach(function (p) {
          list.appendChild(h('div', { class: 'frow' }, h('div', { class: 'fn' }, h('b', { text: p.name + (p.auto ? ' (auto-detected)' : '') }),
            h('small', { text: (p.hasKey ? 'key ' + p.keyMask : 'no key') + ' · ' + p.models + ' models · refreshed ' + ago(p.lastRefresh) }), p.lastError ? h('div', { class: 'note er', text: p.lastError }) : null),
            h('button', { class: 'sw' + (p.enabled ? ' on' : ''), title: p.enabled ? 'Enabled' : 'Disabled', 'aria-label': 'Toggle provider', onclick: async function () { await api('/admin/providers/' + p.id, { method: 'PATCH', body: { enabled: !p.enabled } }).catch(function (e) { toast(e.message, true); }); loadModels(true); load(); } }),
            h('button', { class: 'btn gh sm', text: 'Refresh', onclick: async function (e) { e.currentTarget.textContent = '…'; await api('/admin/providers/' + p.id + '/refresh', { method: 'POST', body: {} }).catch(function (x) { toast(x.message, true); }); loadModels(true); load(); } }),
            h('button', { class: 'btn dg sm', text: 'Remove', onclick: async function () { if (await confirmBox('Remove ' + p.name + '?', 'Its models disappear from the chatbot.', 'Remove', true)) { await api('/admin/providers/' + p.id, { method: 'DELETE' }); loadModels(true); load(); } } })));
        });
      }
      v.on = {}; load().catch(function (e) { err.textContent = e.message; });
    }

    function tabDevice() {
      var list = h('div');
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'On-device models (work with no internet)' }),
        h('p', { class: 'sub', text: 'Small open models that run inside the browser with WebAssembly – even on a phone. Download once (needs internet), then everyone can chat offline. Appears in the chatbot model list as “OFFLINE”.' }), list));
      async function load() {
        var r = await api('/admin/offline'); list.innerHTML = '';
        var running = false;
        r.models.forEach(function (t) {
          var j = t.job || {}, pc = j.total ? Math.round(j.done / j.total * 100) : 0; if (j.state === 'running') running = true;
          list.appendChild(h('div', { class: 'frow' }, h('div', { class: 'fn' }, h('b', { text: t.label }), h('small', { text: t.note + ' · ~' + t.sizeMB + ' MB' }),
            j.state === 'running' ? h('div', { class: 'prog' }, h('i', { style: 'width:' + pc + '%' })) : null, j.state === 'error' ? h('div', { class: 'note er', text: 'Download failed: ' + j.error }) : null),
            t.installed ? h('span', { class: 'pill ok', text: 'INSTALLED' }) : h('button', { class: 'btn sm', disabled: j.state === 'running', text: j.state === 'running' ? pc + '%' : 'Download', onclick: async function () { try { await api('/admin/offline/' + t.key, { method: 'POST', body: {} }); load(); } catch (e) { toast(e.message, true); } } })));
        });
        if (running && !timers.length) timers.push(setInterval(load, 1200));
        if (!running && timers.length) { timers.forEach(clearInterval); timers = []; loadModels(true); }
      }
      load().catch(function (e) { list.appendChild(h('div', { class: 'note er', text: e.message })); });
    }

    function tabSettings() {
      var sp = h('textarea', { rows: 5, style: 'width:100%' }), bl = h('input', { style: 'width:100%' }), mx = h('input', { type: 'number', min: 1, max: 500, style: 'width:140px' }), msg = h('div', { class: 'note' });
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Assistant settings' }),
        h('div', { class: 'frm', style: 'flex-direction:column;align-items:stretch' }, h('label', null, 'System prompt (given to every AI chat)', sp), h('label', null, 'Hidden model families (comma-separated words; models whose name contains one are not shown)', bl), h('label', null, 'Max upload size (MB)', mx),
          h('div', null, h('button', { class: 'btn', text: 'Save settings', onclick: async function () {
            try { var r = await api('/admin/settings', { method: 'PUT', body: { systemPrompt: sp.value, blocklist: bl.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean), maxUploadMB: +mx.value } }); S.maxMB = r.settings.maxUploadMB; msg.textContent = 'Saved.'; loadModels(true); } catch (e) { msg.textContent = e.message; }
          } }), ' ', msg))));
      var ipIn = h('input', { placeholder: 'Automatic', 'aria-label': 'IPv4 address', style: 'width:200px', inputmode: 'decimal' }), ipMsg = h('div', { class: 'note' }), det = h('small', { class: 'sub' });
      async function saveIp(v) { try { var r = await api('/admin/settings', { method: 'PUT', body: { lanIp: v } }); ipIn.value = r.settings.lanIp || ''; ipMsg.textContent = 'Saved.'; ipMsg.className = 'note'; var n = await api('/admin/settings'); S.net = n.net; paintNet(); } catch (e) { ipMsg.textContent = e.message; ipMsg.className = 'note er'; } }
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Network address (IPv4)' }),
        h('p', { class: 'sub', text: 'The address other phones and laptops on the same Wi-Fi open. It is shown on the site and in Termux. Leave empty to detect it automatically; type one if the Wi-Fi gave this phone a different address. The site listens on every address, so this only changes what is shown.' }),
        h('div', { class: 'frm' }, h('label', null, 'IPv4 address', ipIn), h('label', null, 'Port', h('input', { value: String(location.port || 80), disabled: true, style: 'width:90px' })),
          h('button', { class: 'btn', text: 'Save address', onclick: function () { saveIp(ipIn.value.trim()); } }), h('button', { class: 'btn gh', text: 'Use automatic', onclick: function () { saveIp(''); } })),
        h('div', { class: 'note', id: 'tt-net-set' }), det, ipMsg));
      ipIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') saveIp(ipIn.value.trim()); });
      content.appendChild(h('div', { class: 'tcard' }, h('h3', { text: 'Maintenance' }), h('p', { class: 'sub', text: 'Clear the global chat history for everyone. This cannot be undone.' }),
        h('button', { class: 'btn dg', text: 'Clear global chat', onclick: async function () { if (await confirmBox('Clear global chat?', 'All global messages are deleted for everyone.', 'Clear', true)) { try { await api('/admin/global/clear', { method: 'POST', body: {} }); toast('Global chat cleared'); } catch (e) { toast(e.message, true); } } } })));
      api('/admin/settings').then(function (r) {
        ipIn.value = r.settings.lanIp || ''; S.net = r.net; det.textContent = 'Detected on this phone now: ' + ((r.net.detected || []).join(', ') || 'none'); paintNet();
        sp.value = r.settings.systemPrompt || ''; bl.value = (r.settings.blocklist || []).join(', '); mx.value = r.settings.maxUploadMB;
      }).catch(function (e) { msg.textContent = e.message; });
    }
    show();
  }
})();
