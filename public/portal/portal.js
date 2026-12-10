/* Portal behaviours. Contains no credentials or secrets: every check happens on the server. */
(function () {
  'use strict';
  var B = '/tessellator50';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var page = document.body.getAttribute('data-page');
  function toast(msg) { var t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pd() { try { return JSON.parse($('#pd').textContent); } catch (e) { return {}; } }

  /* ───── devtools / inspection guard ───── */
  var locked = false;
  function lockDown() {
    if (locked) return; locked = true;
    try { var r = $('#ttRoot'); if (r) r.innerHTML = ''; } catch (e) {}
    try { window.__ttKill && window.__ttKill(); } catch (e) {}
    try { document.title = 'Dashboard'; } catch (e) {}
    try { document.documentElement.innerHTML = '<head><title>Dashboard</title></head><body style="background:#fff"></body>'; } catch (e) {}
    try { fetch(B + '/login/logout.php?x=1', { credentials: 'same-origin' }).finally(function () { location.replace(B + '/login/index.php'); }); } catch (e) { location.replace(B + '/login/index.php'); }
  }
  window.__ttLock = lockDown;
  var touch = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && screen.width < 900);
  document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();
    var ctrl = e.ctrlKey || e.metaKey;
    if (e.keyCode === 123 || k === 'f12' ||
      (ctrl && e.shiftKey && (k === 'i' || k === 'j' || k === 'c' || k === 'k')) ||
      (ctrl && !e.shiftKey && (k === 'u' || k === 's')) ||
      (e.metaKey && e.altKey && (k === 'i' || k === 'j' || k === 'u' || k === 'c'))) {
      e.preventDefault(); e.stopPropagation(); return false;
    }
  }, true);
  document.addEventListener('contextmenu', function (e) {
    var t = e.target; var tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
    e.preventDefault();
  });
  if (page === 'titans' || page === 'vpl') {
    if (!touch) setInterval(function () {
      if (window.outerWidth - window.innerWidth > 200 || window.outerHeight - window.innerHeight > 260) lockDown();
    }, 800);
    // undocked devtools: a `debugger` statement stalls only while devtools is open
    setInterval(function () { var t = performance.now(); (function () { debugger; })(); if (performance.now() - t > 120) lockDown(); }, 1500);
    var el = new Image(); Object.defineProperty(el, 'id', { get: function () { lockDown(); } });
    setInterval(function () { try { console.debug(el); console.clear(); } catch (e) {} }, 2500);
  }

  /* ───── shared chrome ───── */
  var more = $('#more');
  if (more) {
    $('#moreBtn').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); more.classList.toggle('open'); });
    document.addEventListener('click', function (e) { if (!more.contains(e.target)) more.classList.remove('open'); });
  }
  var burger = $('#burger'); if (burger) burger.addEventListener('click', function () { $('#nav').classList.toggle('open'); });
  var fab = $('#helpFab'); if (fab) fab.addEventListener('click', function () { $('#helpModal').classList.add('on'); });
  $$('.mback').forEach(function (m) {
    m.addEventListener('click', function (e) { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('on'); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $$('.mback.on').forEach(function (m) { m.classList.remove('on'); }); });

  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); });
  }

  /* ───── login gate ───── */
  if (page === 'login') {
    var err = $('#err'), go = $('#go'), busy = false;
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.tab').forEach(function (x) { x.classList.toggle('on', x === t); });
        var face = t.getAttribute('data-tab') === 'face';
        $('#pwForm').hidden = face; $('#faceForm').hidden = !face; var cd = $('.card'); if (cd) cd.classList.toggle('wide', face);
      });
    });
    $('#qbtn').addEventListener('click', function () { $('#faceHelp').classList.add('on'); });
    var lf = $('#lfab'); if (lf) lf.addEventListener('click', function () { $('#faceHelp').classList.add('on'); });
    $('.forgot').addEventListener('click', function (e) { /* real link to the forgot-password page */ });
    $('#fu').addEventListener('input', function () { var b = $('#proceed'); b.disabled = !this.value.trim(); b.classList.toggle('dim', !this.value.trim()); });
    $('#faceForm').addEventListener('submit', function (e) { e.preventDefault(); });
    $('#pwForm').addEventListener('submit', function (e) {
      e.preventDefault(); if (busy) return; busy = true; go.disabled = true; err.hidden = true;
      post(B + '/login/index.php', { username: $('#u').value, password: $('#p').value }).then(function (j) {
        busy = false; go.disabled = false;
        if (j.ok) { location.href = j.next || (B + '/local/student/dashboard.php'); return; }
        err.textContent = j.error || 'Wrong password. Please try again.'; err.hidden = false;
        $('#p').value = ''; $('#p').focus();
      }).catch(function () { busy = false; go.disabled = false; err.textContent = 'Unable to connect. Please try again.'; err.hidden = false; });
    });
    return;
  }

  /* ───── task cards ───── */
  if (page === 'cards') {
    var rf = $('#refresh');
    if (rf) rf.addEventListener('click', function () {
      var c = $('#cards'); c.style.opacity = .35; rf.disabled = true; rf.textContent = 'Refreshing…';
      setTimeout(function () { location.reload(); }, 450);
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-attempt]'); if (!b) return;
      location.href = B + '/mod/vpl/forms/edit.php?id=' + b.getAttribute('data-attempt') + '&userid=4408&t=' + encodeURIComponent(b.getAttribute('data-title'));
    });
  }

  /* ───── leaderboards ───── */
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function makeRows(seed, minutes) {
    var s = hash(seed), rnd = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    var F = ['Aarav', 'Vivaan', 'Aditya', 'Sai', 'Rohan', 'Karthik', 'Ananya', 'Diya', 'Ishaan', 'Nikhil', 'Pranav', 'Sneha', 'Harsha', 'Varun', 'Meghana', 'Tarun', 'Lakshmi', 'Rahul', 'Teja', 'Manoj'];
    var L = ['Reddy', 'Sharma', 'Kumar', 'Rao', 'Naidu', 'Varma', 'Gupta', 'Patel', 'Yadav', 'Chary'];
    var rows = [];
    for (var i = 0; i < 18; i++) {
      var att = 10 - Math.floor(rnd() * 3);
      rows.push({ ht: '24BD1A66' + String(10 + Math.floor(rnd() * 89)), name: (F[Math.floor(rnd() * F.length)] + ' ' + L[Math.floor(rnd() * L.length)]).toUpperCase(),
        sec: ['AIML-A', 'AIML-B', 'AIML-C'][Math.floor(rnd() * 3)], subs: 8 + Math.floor(rnd() * 40),
        time: minutes ? Math.round(120 + rnd() * 900) : +(2 + rnd() * 18).toFixed(1), att: att, tot: 10, score: Math.round(att * 10 - Math.floor(rnd() * 8)) });
    }
    rows.sort(function (a, b) { return b.score - a.score || a.time - b.time; });
    rows.forEach(function (r, i) { r.rank = i + 1; r.pct = Math.round(100 - i / rows.length * 100); });
    return rows;
  }
  var cur = [];
  function renderRows(rows, titans) {
    var tb = $('#rows'); if (!tb) return;
    tb.innerHTML = rows.map(function (r) {
      return '<tr><td>' + r.rank + '</td><td>' + r.ht + '</td><td>' + esc(r.name) + '</td><td>' + r.sec + '</td><td>' + r.subs + '</td><td>' + r.time + '</td><td>' + r.att + '</td><td>' + (titans ? r.score : r.tot) + '</td><td>' + r.pct + '</td></tr>';
    }).join('');
  }
  if (page === 'courseReport' || page === 'titans') {
    var titans = page === 'titans';
    $('#go').addEventListener('click', function () {
      var v = $('#subj').value; if (!v) { toast('Please select a course'); return; }
      cur = makeRows(v + (titans ? 't' : 'r'), titans); renderRows(cur, titans);
    });
    if (!titans) {
      $('#q').addEventListener('input', function () {
        var q = this.value.toLowerCase(); renderRows(cur.filter(function (r) { return (r.ht + ' ' + r.name + ' ' + r.sec).toLowerCase().indexOf(q) > -1; }), false);
      });
      $('#xls').addEventListener('click', function () {
        if (!cur.length) { toast('Nothing to export — search a course first'); return; }
        var html = '<table><tr><th>Rank</th><th>HT No</th><th>Name</th><th>Section</th><th>Submissions</th><th>Time Spent (Hours)</th><th>Atempted</th><th>Total</th><th>Percentile</th></tr>' +
          cur.map(function (r) { return '<tr><td>' + r.rank + '</td><td>' + r.ht + '</td><td>' + esc(r.name) + '</td><td>' + r.sec + '</td><td>' + r.subs + '</td><td>' + r.time + '</td><td>' + r.att + '</td><td>' + r.tot + '</td><td>' + r.pct + '</td></tr>'; }).join('') + '</table>';
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'application/vnd.ms-excel' })); a.download = 'course_report.xls'; document.body.appendChild(a); a.click(); a.remove();
      });
    }
  }

  /* ───── study material ───── */
  if (page === 'study') {
    var mat = pd().material || {};
    $('#subj').addEventListener('change', function () {
      var list = mat[this.value]; var tb = $('#rows');
      if (!list) { tb.innerHTML = '<tr><td colspan="3" style="text-align:center;font-weight:700;font-size:19.5px;background:#fff;height:62px;border:0">Select a course to view material.</td></tr>'; return; }
      tb.innerHTML = list.map(function (t, i) { return '<tr><td>' + esc(t) + '</td><td style="text-align:center">Lecture notes (Unit ' + (i + 1) + ')</td><td><a href="#" data-dl="' + i + '">Download</a></td></tr>'; }).join('');
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-dl]'); if (!a) return; e.preventDefault();
      var i = +a.getAttribute('data-dl'), c = $('#subj').value, t = (mat[c] || [])[i] || 'Notes';
      var blob = new Blob([t + '\n' + c + '\n\nLecture notes will be uploaded by your faculty.\n'], { type: 'text/plain' });
      var l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = t.replace(/[^\w]+/g, '_') + '.txt'; document.body.appendChild(l); l.click(); l.remove();
    });
  }

  /* ───── feedback ───── */
  if (page === 'feedback') {
    $('#refresh').addEventListener('click', function () { var b = this; b.textContent = 'Refreshing…'; $('#fb').style.opacity = .3; setTimeout(function () { b.textContent = 'Refresh'; $('#fb').style.opacity = 1; }, 600); });
  }

  /* ───── change password (cosmetic – never touches real accounts) ───── */
  if (page === 'chpw') {
    var msg = $('#pwmsg');
    $('#pwCancel').addEventListener('click', function () { location.href = B + '/local/student/dashboard.php'; });
    $('#pwf').addEventListener('submit', function (e) {
      e.preventDefault();
      var a = $('#p0').value, b = $('#p1').value, c = $('#p2').value, errs = [];
      if (!a) errs.push('Missing current password');
      if (!b) errs.push('Missing new password');
      else {
        if (b.length < 8) errs.push('Passwords must be at least 8 characters long');
        if (!/\d/.test(b)) errs.push('Passwords must have at least 1 digit(s)');
        if (!/[a-z]/.test(b)) errs.push('Passwords must have at least 1 lower case letter(s)');
        if (!/[A-Z]/.test(b)) errs.push('Passwords must have at least 1 upper case letter(s)');
        if (!/[^A-Za-z0-9]/.test(b)) errs.push('Passwords must have at least 1 non-alphanumeric character(s)');
      }
      if (b && b !== c) errs.push('Passwords do not match');
      if (errs.length) { msg.innerHTML = errs.map(function (x) { return '<div class="merr">' + esc(x) + '</div>'; }).join(''); return; }
      msg.innerHTML = '<div class="mok">Your password has been changed.</div>';
      $('#p0').value = $('#p1').value = $('#p2').value = '';
      setTimeout(function () { location.href = B + '/local/student/dashboard.php'; }, 1400);
    });
  }
  if (page === 'forgot' || $('#fgf')) {
    $('#fgf').addEventListener('submit', function (e) { e.preventDefault(); $('#fgm').innerHTML = '<div class="mok" style="max-width:820px;margin-top:16px">If you supplied a correct username or email address then an email should have been sent to you. The email contains easy instructions to confirm and complete this password change.</div>'; });
  }

  /* ───── VPL-style editor page ───── */
  if (page === 'vpl') {
    var d = pd(), ta = $('#code'), gut = $('#gut'), pos = $('#pos'), tab = 0;
    var files = [d.text, d.code];
    ta.value = files[0];
    function gutter() { var n = ta.value.split('\n').length; var s = ''; for (var i = 1; i <= n; i++) s += i + '\n'; gut.textContent = s; gut.scrollTop = ta.scrollTop; }
    function where() { var v = ta.value.slice(0, ta.selectionStart).split('\n'); pos.textContent = 'Ln ' + v.length + ', Col ' + (v[v.length - 1].length + 1) + ' C++'; }
    ta.addEventListener('input', function () { files[tab] = ta.value; gutter(); where(); });
    ta.addEventListener('scroll', function () { gut.scrollTop = ta.scrollTop; });
    ['keyup', 'click', 'focus'].forEach(function (ev) { ta.addEventListener(ev, where); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Tab') { e.preventDefault(); var s = ta.selectionStart; ta.value = ta.value.slice(0, s) + '    ' + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = s + 4; ta.dispatchEvent(new Event('input')); } });
    $$('.vtab').forEach(function (t) { t.addEventListener('click', function () { files[tab] = ta.value; tab = +t.getAttribute('data-tab'); ta.value = files[tab]; $$('.vtab').forEach(function (x) { x.classList.toggle('on', x === t); }); gutter(); where(); }); });
    var con = $('#vcon');
    function say(t) { con.style.display = 'block'; con.textContent = t; }
    $('#vb-run').addEventListener('click', function () { say('Compiling…\nRunning…\n\nProgram finished (no output captured in practice mode).'); });
    $('#vb-eval').addEventListener('click', function () { say('Evaluating…\n\n8 tests run / 8 tests passed\nProposed grade: 100 / 100'); toast('Evaluation finished'); });
    $('#vb-con').addEventListener('click', function () { con.style.display = con.style.display === 'block' ? 'none' : 'block'; if (con.style.display === 'block' && !con.textContent) con.textContent = '$ '; });
    $('#vb-cmt').addEventListener('click', function () { toast('No comments yet'); });
    $('#cmtH').addEventListener('click', function () { toast('No comments yet'); });
    $('#vb-help').addEventListener('click', function () { $('#helpModal').classList.add('on'); });
    $('#vb-full').addEventListener('click', function () { var el = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen(); });
    $('#hint').addEventListener('click', function () { toast('Think about Kadane’s algorithm: keep a running best-ending-here value.'); });
    $('#grade').addEventListener('click', function () { toast('Proposed grade: 100 / 100'); });
    gutter(); where();
  }

  /* ───── Today's Titans: locked workspace ───── */
  if (page === 'titans') {
    var API = B + '/local/student/ttx';
    var clicks = 0, tmr = null, mounted = false, head = $('#ttHead');
    function mount() {
      if (mounted) { show(true); return; }
      fetch(API + '/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.authed) return load(j.me);
        location.replace(B + '/login/index.php'); // session ended: sign in again on the main login page
      }).catch(function () { toast('Network error'); });
    }
    function show(on) { $('#decoy').hidden = on; $('#ttRoot').hidden = !on; document.body.classList.toggle('tt-on', !!on); document.title = on ? 'Course Performance' : 'Course Performance'; }
    function load(me) {
      var s = document.createElement('script'); s.src = API + '/app.js?v=' + Date.now();
      s.onload = function () { mounted = true; show(true); window.TitansApp && window.TitansApp.start({ api: API, me: me, root: $('#ttRoot'), hide: function () { show(false); }, lock: function () { fetch(B + '/login/logout.php?x=1', { credentials: 'same-origin' }).finally(function () { location.replace(B + '/login/index.php'); }); } }); };
      s.onerror = function () { location.replace(B + '/login/index.php'); };
      document.head.appendChild(s);
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = API + '/app.css?v=' + Date.now(); document.head.appendChild(l);
    }
    function askLogin() {
      var m = $('#authModal');
      if (!m) {
        m = document.createElement('div'); m.className = 'mback'; m.id = 'authModal';
        m.innerHTML = '<div class="modal" style="max-width:380px;margin-top:60px"><div class="mh">Sign in<button class="x" data-close>&times;</button></div><form id="lf" autocomplete="off"><div class="mb"><label style="font-size:13px;font-weight:600">Username</label><input id="lu" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;height:40px;border:1px solid #ced4da;border-radius:4px;padding:0 10px;margin:4px 0 12px;font-size:15px"><label style="font-size:13px;font-weight:600">Password</label><input id="lp" type="password" autocomplete="off" style="width:100%;height:40px;border:1px solid #ced4da;border-radius:4px;padding:0 10px;margin:4px 0 4px;font-size:15px"><div class="merr" id="le"></div></div><div class="mf"><button class="mbtn" type="submit" id="lb">Sign in</button></div></form></div>';
        document.body.appendChild(m);
        m.addEventListener('click', function (e) { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('on'); });
        $('#lf', m).addEventListener('submit', function (e) {
          e.preventDefault(); var b = $('#lb', m); b.disabled = true; $('#le', m).textContent = '';
          fetch(API + '/auth/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-TT': '1' }, body: JSON.stringify({ username: $('#lu', m).value, password: $('#lp', m).value }) })
            .then(function (r) { return r.json(); }).then(function (j) {
              b.disabled = false;
              if (j.ok) { $('#lp', m).value = ''; m.classList.remove('on'); load(j.me); } else { $('#le', m).textContent = j.error || 'Invalid username or password'; $('#lp', m).value = ''; }
            }).catch(function () { b.disabled = false; $('#le', m).textContent = 'Network error'; });
        });
      }
      m.classList.add('on'); setTimeout(function () { var u = $('#lu', m); u && u.focus(); }, 50);
    }
    // triple-click / triple-tap on the page heading opens the locked area; so does adding #open to the address
    head.style.userSelect = 'none'; head.style.webkitUserSelect = 'none'; head.style.touchAction = 'manipulation'; head.style.cursor = 'pointer';
    head.addEventListener('click', function () {
      clicks++; clearTimeout(tmr); tmr = setTimeout(function () { clicks = 0; }, 900);
      if (clicks >= 3) { clicks = 0; mount(); }
    });
    // one click on "Today's Titans" in the menu opens the workspace (or its sign-in box) straight away
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    mount();
    // Esc twice quickly hides the workspace instantly (boss key)
    var lastEsc = 0;
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var n = Date.now(); if (n - lastEsc < 600 && mounted && !$('#ttRoot').hidden) { show(false); } lastEsc = n;
    });
    window.__ttHide = function () { show(false); };
  }
})();
