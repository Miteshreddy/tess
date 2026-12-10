'use strict';
// Renders the look-alike student portal. All content is decorative except the
// Today's Titans page, which hosts the locked workspace.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const D = require('./portal-data');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ASSET = D.BASE + '/theme';
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='30' fill='%23eef0fb' stroke='%236b5fd4' stroke-width='4'/%3E%3Cpath d='M16 22h32v7H37v21h-9V29H16z' fill='%233b3bb0'/%3E%3C/svg%3E";

function head(title, css) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<link rel="icon" href="${FAVICON}">
<link rel="stylesheet" href="${ASSET}/${css || 'portal.css'}">
</head>`;
}

function navbar(active, opts = {}) {
  const links = opts.home ? [['Home', D.BASE + '/index.php']].concat(D.nav.filter(x => x[0] !== 'Feedback')) : D.nav;
  const items = links.map(([t, u]) => `<a href="${u}"${active === t ? ' class="active"' : ''}>${esc(t)}</a>`).join('');
  return `<nav class="nav" id="nav"><a class="brand" href="${D.S}/dashboard.php"><img src="${ASSET}/img/logo.jpg" alt="tessellator"></a>
<div class="links">${items}
<div class="more" id="more"><a href="#" id="moreBtn"${active === 'More' ? ' class="active"' : ''}>More<span class="caret"></span></a>
<div class="menu"><a href="${D.BASE}/index.php">Home</a><a href="${D.BASE}/user/profile.php">Profile</a><a href="${D.BASE}/login/change_password.php">Change password</a></div></div></div>
<a class="logout" href="${D.BASE}/login/logout.php">Log out (${esc(cfg.DISPLAY_NAME)})</a><button class="burger" id="burger" aria-label="menu">&#9776;</button></nav>`;
}

function shell({ title, active, body, page, home, data, css, extra = '', scroll }) {
  return `${head(title, css)}<body data-page="${page}"${scroll ? ' class="scroll"' : ''}>
${navbar(active, { home })}
${body}
<div class="help-fab" id="helpFab" title="Help">?</div>
<div class="mback" id="helpModal"><div class="modal"><div class="mh">Need help?<button class="x" data-close>&times;</button></div>
<div class="mb">For any issue with tasks, grades or reports please contact your course coordinator, or write to the support desk of your department.<br><br>You can also refresh the page and try again.</div>
<div class="mf"><button class="mbtn" data-close>Close</button></div></div></div>
<div class="toast" id="toast"></div>
${data ? `<script type="application/json" id="pd">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}
${extra}
<script src="${ASSET}/portal.js"></script>
</body></html>`;
}

const ICON_CHECK = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="none" stroke="#eb6645" stroke-width="1.6"/><path d="M4.6 8.2l2.3 2.3 4.5-4.7" fill="none" stroke="#eb6645" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="none" stroke="#555" stroke-width="1.4"/><path d="M8 4.2V8l2.6 1.6" fill="none" stroke="#555" stroke-width="1.4" stroke-linecap="round"/></svg>';

function taskCards(list, { status, completed }) {
  return list.map(t => `<div class="card"><div class="thumb"><div class="t1">${esc(t.course)}</div><div class="t2">${esc(t.kind)}</div></div>
<div class="body"><h2>${esc(t.title)}</h2>
<div class="status">${ICON_CHECK}<span>${esc(status)}</span></div>
<div class="when">${ICON_CLOCK}<span>on ${esc(t.when)}</span></div><hr>
<div class="actions">${completed
    ? `<div class="stat s1">Submissions<br>${t.subs}</div><div class="stat s2">Grade<br>${t.grade}</div>`
    : `<button class="attempt" data-attempt="${t.id}" data-title="${esc(t.title)}">Attempt</button>`}</div></div></div>`).join('');
}

const pages = {
  dashboard() {
    return shell({ title: 'Dashboard', active: 'Dashboard', page: 'cards', scroll: true,
      body: `<div class="page"><div class="toolbar-r"><button class="btn-orange refresh" id="refresh">Refresh</button></div><div class="cards" id="cards">${taskCards(D.dashboard, { status: 'Started' })}</div></div>` });
  },
  assignments() {
    return shell({ title: 'Assignments', active: 'Assignments', page: 'cards', scroll: true,
      body: `<div class="page"><div class="toolbar-r"><button class="btn-orange refresh" id="refresh">Refresh</button></div><div class="cards" id="cards">${taskCards(D.assignments, { status: 'Started' })}</div></div>` });
  },
  completed() {
    return shell({ title: 'Completed Tasks', active: 'Completed Tasks', page: 'cards', scroll: true,
      body: `<div class="page"><div class="cards first-gap" id="cards" style="padding-top:53px">${taskCards(D.completed, { status: 'INPROGRESS', completed: true })}</div></div>` });
  },
  titans() {
    return shell({ title: 'Course Performance', active: "Today's Titans", page: 'titans', css: 'portal.css',
      data: { courses: D.courses },
      body: `<div id="decoy"><div class="page" style="padding:0"><h1 class="hdr-title" id="ttHead">Todays Titans</h1>
<div class="filters"><div><label for="subj">Subject</label><select class="sel" id="subj"><option value="">Select a course</option>${D.courses.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
<button class="btn-orange btn-search" id="go">SEARCH</button></div><hr class="rule">
<p class="note-g">Note: The ranking is determined by highest total score, followed by lowest total time spent, and finally by lowest submissions in case of further ties.</p>
<div class="tbl-wrap"><table class="o"><colgroup><col style="width:6.07%"><col style="width:7.08%"><col style="width:6.91%"><col style="width:8.51%"><col style="width:13.56%"><col style="width:22.91%"><col style="width:12.05%"><col style="width:11.88%"><col style="width:11.03%"></colgroup><thead><tr><th>Rank</th><th>Ht No</th><th>Name</th><th>Section</th><th>Submissions</th><th>Time Spent (minutes)</th><th>Attempted</th><th>Score</th><th>Percentile</th></tr></thead><tbody id="rows"></tbody></table></div></div></div>
<div id="ttRoot" hidden></div>` });
  },
  courseReport() {
    return shell({ title: 'Course Performance', active: 'Course Report', page: 'courseReport',
      body: `<div class="page" style="padding:0"><h1 class="hdr-title">Course Report</h1>
<div class="filters"><div><label for="subj">Subject</label><select class="sel" id="subj"><option value="">Select a course</option>${D.courses.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
<button class="btn-orange btn-search" id="go">SEARCH</button></div><hr class="rule">
<div class="search-row"><input id="q" placeholder="search"><button class="xls" id="xls">XLS</button></div>
<div class="tbl-wrap"><table class="o"><colgroup><col style="width:6.57%"><col style="width:8.26%"><col style="width:7.58%"><col style="width:9.27%"><col style="width:14.83%"><col style="width:22.75%"><col style="width:12.13%"><col style="width:6.49%"><col style="width:12.13%"></colgroup><thead><tr><th>Rank</th><th>HT No</th><th>Name</th><th>Section</th><th>Submissions</th><th>Time Spent (Hours)</th><th>Atempted</th><th>Total</th><th>Percentile</th></tr></thead><tbody id="rows"></tbody></table></div></div>` });
  },
  reports() {
    return shell({ title: 'Reports', active: 'Reports', page: 'reports', scroll: true,
      body: `<div class="page"><h1 class="h1">${esc(cfg.DISPLAY_NAME)}</h1><div class="tw" style="margin:17px 14px 0 15px"><table class="wtbl"><thead><tr><th style="width:142px">S No</th><th>Course</th><th style="width:449px">Overall Course Report</th></tr></thead><tbody>${D.reportCourses.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c)}</td><td><a href="${D.S}/report_view.php?c=${encodeURIComponent(c)}">View Report</a></td></tr>`).join('')}</tbody></table></div></div>` });
  },
  reportView(course) {
    const rows = D.board(course, false).slice(0, 12);
    const me = { ht: cfg.ROLL_NO, name: cfg.DISPLAY_NAME, sec: 'AIML-C', subs: 31, time: '9.4', att: 10, tot: 10, score: 100, rank: 4, pct: 90 };
    return shell({ title: 'Reports', active: 'Reports', page: 'plain',
      body: `<div class="page"><h1 class="h1">${esc(cfg.DISPLAY_NAME)}</h1><h2 class="sm-title">${esc(course)}</h2><div class="tw" style="margin:10px 14px 0 15px"><table class="wtbl"><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody><tr><td>Overall rank</td><td>${me.rank}</td></tr><tr><td>Submissions</td><td>${me.subs}</td></tr><tr><td>Time spent (hours)</td><td>${me.time}</td></tr><tr><td>Attempted / Total</td><td>${me.att} / ${me.tot}</td></tr><tr><td>Percentile</td><td>${me.pct}</td></tr></tbody></table></div><p style="margin:20px 15px"><a href="${D.S}/reports.php">&larr; Back to reports</a></p></div>` });
  },
  api() {
    return shell({ title: 'API Reference', active: 'API Reference', page: 'plain',
      body: `<div class="page" style="padding-top:42px"><div class="tw" style="margin-right:-12px"><table class="wtbl"><thead><tr><th style="width:131px;padding-left:29px">S No</th><th style="width:203px">Language</th><th>Version</th><th style="width:159px">API Link</th></tr></thead><tbody>${D.apis.map((a, i) => `<tr><td style="padding-left:29px">${i + 1}</td><td>${esc(a.lang)}</td><td>${esc(a.ver)}</td><td><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" title="Open"><svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg></a></td></tr>`).join('')}</tbody></table></div></div>` });
  },
  study() {
    return shell({ title: 'Study Material', active: 'Study Material', page: 'study', data: { material: D.material },
      body: `<div class="page" style="padding-top:42px"><label style="display:block;font-size:15.8px;margin-bottom:8px">Select Course:</label>
<select class="sel" id="subj" style="width:208px;height:39px;font-size:15px;border-radius:4px"><option value="">Select Course</option>${D.courses.map(c => `<option>${esc(c)}</option>`).join('')}</select>
<div class="tw" style="margin-top:22px;margin-right:-12px"><table class="wtbl"><thead><tr><th style="width:40%">Topic</th><th style="width:40%">Material</th><th>Action</th></tr></thead><tbody id="rows"><tr><td colspan="3" style="text-align:center;font-weight:700;font-size:19.5px;background:#fff;height:62px;border:0">Select a course to view material.</td></tr></tbody></table></div></div>` });
  },
  feedback() {
    return shell({ title: 'Feedback', active: 'Feedback', page: 'feedback',
      body: `<div class="page"><div class="toolbar-r" style="padding:41px 46px 0 0"><button class="btn-orange refresh" id="refresh" style="height:29px">Refresh</button></div><div class="empty-note" id="fb">No activities found for the user</div></div>` });
  },
  changePassword() {
    return shell({ title: 'Change password', active: 'More', page: 'chpw', home: true,
      body: `<div class="page"><h1 class="h1">${esc(cfg.DISPLAY_NAME)}</h1><h2 class="sm-title" style="margin-top:3px">Change password</h2>
<form class="mform" id="pwf" autocomplete="off" novalidate>
<div class="mrow" style="margin-bottom:19px"><div class="lbl" style="padding-top:7px;color:#212529">Username</div><div style="margin-top:-1px">${esc(cfg.ROLL_NO.toLowerCase())}</div></div>
<div class="mrow"><div class="lbl"></div><div style="width:1085px;flex:none;font-size:15.5px;line-height:1.5">The password must have at least 8 characters, at least 1 digit(s), at least 1 lower case letter(s), at least 1 upper case letter(s), at least 1 special character(s) such as as *, -, or #</div></div>
<div class="mrow"><div class="lbl">Current password</div><div class="req"><span class="reqico" style="left:-40px;position:relative">!</span></div><div class="ctl"><input type="password" id="p0" autocomplete="off"></div></div>
<div class="mrow"><div class="lbl">New password</div><div class="req"><span class="reqico" style="left:-40px;position:relative">!</span></div><div class="ctl"><input type="password" id="p1" autocomplete="off"></div></div>
<div class="mrow"><div class="lbl">New password (again)</div><div class="req"><span class="reqico" style="left:-40px;position:relative">!</span></div><div class="ctl"><input type="password" id="p2" autocomplete="off"></div></div>
<div id="pwmsg"></div><hr style="border:0;border-top:1px solid #dee2e6;margin:20px 0 10px">
<div style="padding-left:371px"><button class="mbtn" type="submit">Save changes</button> <button class="mbtn sec" type="button" id="pwCancel">Cancel</button></div>
<p style="margin-top:34px;font-size:16px;display:flex;align-items:center;gap:10px"><span class="reqico">!</span> Required</p></form></div>` });
  },
  home() {
    return shell({ title: 'tessellator', active: '', page: 'plain', home: true,
      body: `<div class="page"><h1 class="h1">Welcome, ${esc(cfg.DISPLAY_NAME)}</h1><p style="margin-top:14px;max-width:760px">Use the menu above to open your <a href="${D.S}/dashboard.php">dashboard</a>, <a href="${D.S}/assignments.php">assignments</a> and <a href="${D.S}/reports.php">reports</a>.</p></div>` });
  },
  profile() {
    return shell({ title: 'Profile', active: 'More', page: 'plain',
      body: `<div class="page"><h1 class="h1">${esc(cfg.DISPLAY_NAME)}</h1><div class="tw" style="margin-top:14px"><table class="wtbl"><tbody><tr><td style="width:240px"><b>Username</b></td><td>${esc(cfg.ROLL_NO.toLowerCase())}</td></tr><tr><td><b>Programme</b></td><td>B.Tech – Artificial Intelligence &amp; Machine Learning</td></tr><tr><td><b>Semester</b></td><td>3-1 (2026-27)</td></tr><tr><td><b>Country</b></td><td>India</td></tr></tbody></table></div><p style="margin-top:20px"><a href="${D.BASE}/login/change_password.php">Change password</a></p></div>` });
  },
  vpl(id, title) {
    const code = `#include <bits/stdc++.h>\nusing namespace std;\n\nint maxSubArray(vector<int>& points) {\n    // write your code here\n    return 0;\n}\n\nint main() {\n    int n;\n    cin >> n;\n    vector<int> points(n);\n    for (auto &x : points) cin >> x;\n    cout << maxSubArray(points) << endl;\n    return 0;\n}\n`;
    const text = `You are playing a game. There are N boxes placed in a row (0-indexed),\nevery box has some points. You need to play the game with the following rules:\n - Initially your score is  '0' points.\n    - Suppose the box has P points in it.\n      if p>0 you will gain P points, if p<0 you will loose P points.\n    - You are allowed to choose any number of consecutive boxes, atleast 1\n\nYou are given the points in the N boxes as points[].\nYour target is to maximize your score, and return the highest score possible.\n\nInput Format:\n-------------\nLine-1: An integer N.\nLine-2: N space separated integers, points[].\n\nOutput Format:\n--------------\nAn integer, print the highest score\n\nSample Input-1:\n---------------\n5\n-2 1 -3 4 -1\n\nSample Output-1:\n----------------\n4\n`;
    const ic = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
    return shell({ title: `${title} - Edit`, active: 'Dashboard', page: 'vpl', css: 'portal.css',
      data: { code, text, title },
      body: `<div class="vpl" style="position:relative"><h1>${esc(title)}</h1><button class="hintbtn" id="hint">HINT</button>
<div class="vtool">
<button class="vb on" id="vb-menu" title="Menu">${ic('M4 11h16v2H4z')}</button>
<button class="vb dis" title="Save">${ic('M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM15 9H5V5h10v4z')}</button>
<button class="vb" id="vb-run" title="Run">${ic('M12 2C8 5 6 9 6 13l-3 3 4 1 1 4 3-3c4 0 8-2 11-6-1-5-4-9-10-10zm2 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4z')}</button>
<button class="vb" id="vb-eval" title="Evaluate">${ic('M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 14l-5-5 1.4-1.4L10 14.2l7.6-7.6L19 8z')}<span class="bdg">1</span></button>
<button class="vb" id="vb-cmt" title="Comments">${ic('M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z')}</button>
<button class="vb" id="vb-con" title="Console">${ic('M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM7 16l-1.4-1.4L8.2 12 5.6 9.4 7 8l4 4zm10 0h-5v-2h5z')}</button>
<span class="vsep"></span>
<button class="vb" title="Open">${ic('M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z')}</button>
<button class="vb dis" title="New">${ic('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z')}</button>
<button class="vb dis" title="Rename">${ic('M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z')}</button>
<button class="vb dis" title="Delete">${ic('M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z')}</button>
<button class="vb" title="Download">${ic('M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z')}</button>
<button class="vb" title="Reload">${ic('M12 4V1L8 5l4 4V6a6 6 0 0 1 5.65 8h2.1A8 8 0 0 0 12 4zm0 14a6 6 0 0 1-5.65-8h-2.1A8 8 0 0 0 12 20v3l4-4-4-4v3z')}</button>
<button class="vb" title="Font size">${ic('M5 4v3h5.5v12h3V7H19V4H5z')}</button>
<button class="vb" title="Theme">${ic('M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2a4 4 0 0 0 4-4c0-1.66-1.34-3-3-3zm13.71-9.37-1.34-1.34a1 1 0 0 0-1.41 0L9 12.25 11.75 15l8.96-8.96a1 1 0 0 0 0-1.41z')}</button>
<button class="vb dis" title="Undo">${ic('M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62A7.96 7.96 0 0 1 12.5 10c3.54 0 6.55 2.31 7.6 5.5l2.37-.78A10.5 10.5 0 0 0 12.5 8z')}</button>
<button class="vb dis" title="Redo">${ic('M18.4 10.6A10.5 10.5 0 0 0 11.5 8c-4.65 0-8.58 3.03-9.97 7.22L3.9 16a8.002 8.002 0 0 1 7.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z')}</button>
<button class="vb" title="Go to line">${ic('M3 11l18-8-8 18-2-8-8-2z')}</button>
<button class="vb" title="Find">${ic('M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z')}</button>
<button class="vb" title="Replace">${ic('M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z')}</button>
<button class="vb" title="Zoom">${ic('M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zM12 10h-2v2H9v-2H7V9h2V7h1v2h2v1z')}</button>
<button class="vb" id="vb-full" title="Full screen">${ic('M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z')}</button>
<button class="vb" id="vb-help" title="Help">${ic('M11 18h2v-2h-2v2zm1-16a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm0-14a4 4 0 0 0-4 4h2a2 2 0 1 1 4 0c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5a4 4 0 0 0-4-4z')}</button>
</div>
<div class="wrap"><div class="main">
<div class="vtabs"><div class="vtab on" data-tab="0">${esc(title.split('_').pop().replace(/\(.*\)/, ''))} <span style="opacity:.5">&#9707;</span> <span style="opacity:.6">&#8855;</span></div><div class="vtab" data-tab="1">${esc(title.split('_').pop().replace(/\(.*\)/, ''))}.cpp <span style="opacity:.6">&#8855;</span></div></div>
<div class="ed"><div class="gut" id="gut"></div><textarea id="code" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea><div class="pos" id="pos">Ln 1, Col 1 C++</div></div>
<div class="vconsole" id="vcon"></div></div>
<div class="side"><div class="pbox"><div class="ph" id="grade"><span>&#9656; Proposed grade: 100 / 100</span></div></div><div class="pbox" style="min-height:34px"></div>
<div class="pbox"><div class="ph" id="cmtH"><span>&#9662; Comments</span><span style="border:1px solid #bbb;padding:0 3px;font-size:11px">&#9654;</span></div></div>
<div class="sumbox" id="sum"><b>Summary of tests</b>\n+---------------------+\n|  8 tests run/ 8 tests passed\n+---------------------+</div></div></div></div>` });
  },
  forgot() {
    return shell({ title: 'Forgot password', active: '', page: 'plain', home: true,
      body: `<div class="page"><h1 class="h1">Forgotten password</h1><p style="margin-top:14px;max-width:820px">To reset your password, submit your username or your email address below. If we can find you in the database, an email will be sent to your email address, with instructions how to get access again.</p>
<form id="fgf" style="margin-top:18px;max-width:820px"><div style="border:1px solid #dee2e6;padding:18px;border-radius:4px"><b>Search by username</b><div style="margin-top:10px"><input style="width:260px;height:38px;border:1px solid #ced4da;border-radius:4px;padding:6px 12px" id="fu"> <button class="mbtn" type="submit">Search</button></div></div></form><div id="fgm"></div></div>` });
  }
};

// ── login (gate) page ───────────────────────────────────────────────────────
const KMIT_SVG = `<svg class="kmit" viewBox="0 0 248 70" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Institute logo">
<path d="M26 4C8 14 4 38 18 56c10 11 28 12 42 6" fill="none" stroke="#1f7a99" stroke-width="5" stroke-linecap="round"/>
<path d="M22 30c8 22 36 28 58 8" fill="none" stroke="#e5862b" stroke-width="5" stroke-linecap="round"/>
<text x="36" y="40" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-weight="700" font-size="34" fill="#1c1c1c">Kmit</text><circle cx="92" cy="12" r="3.2" fill="#e5862b"/>
<line x1="104" y1="12" x2="104" y2="62" stroke="#cfd8dc" stroke-width="1"/>
<text x="112" y="24" font-family="Inter,Arial,sans-serif" font-size="12.5" fill="#2b8aa8" letter-spacing="1.6">KESHAV</text>
<text x="112" y="40" font-family="Inter,Arial,sans-serif" font-size="12" fill="#2b8aa8" letter-spacing=".4">MEMORIAL INSTITUTE</text>
<text x="112" y="54" font-family="Inter,Arial,sans-serif" font-size="12" fill="#2b8aa8" letter-spacing=".4">OF TECHNOLOGY</text>
<text x="112" y="66" font-family="Inter,Arial,sans-serif" font-size="8" fill="#e5862b" letter-spacing=".5">POWERED BY GENESIS</text></svg>`;
const TOOFAAN_SVG = `<svg class="toofaan" viewBox="0 0 230 70" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Face login"><defs><linearGradient id="fl" x1="0" x2="1"><stop offset="0" stop-color="#f6a21a"/><stop offset="1" stop-color="#ffcf4a"/></linearGradient></defs>
<g transform="skewX(-14) translate(14 0)"><text x="12" y="53" textLength="200" lengthAdjust="spacingAndGlyphs" font-family="Impact,'Arial Black',Inter,sans-serif" font-weight="900" font-size="44" fill="url(#fl)" stroke="url(#fl)" stroke-width="3">TOOFAAN</text>
<text x="10" y="52" textLength="200" lengthAdjust="spacingAndGlyphs" font-family="Impact,'Arial Black',Inter,sans-serif" font-weight="900" font-size="44" fill="#111">TOOFAAN</text></g></svg>`;

function logoImg(name, svg) {
  const f = path.join(cfg.ROOT, 'public', 'portal', 'img', name + '.png');
  return fs.existsSync(f) ? `<img class="${name}" src="${ASSET}/img/${name}.png" alt="${name}">` : svg;
}

function login() {
  return `${head('tessellator: Log in to the site', 'login.css')}<body data-page="login">
<button class="lfab" id="lfab" type="button" aria-label="Help">?</button><div class="wrap"><div class="card"><div class="logos">${logoImg('kmit', KMIT_SVG)}</div>
<div class="toof"><div class="tbox">${logoImg('toofaan', TOOFAAN_SVG)}</div><button class="qbtn" id="qbtn" type="button" aria-label="Help"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg></button></div>
<div class="panel"><div class="tabs"><button class="tab on" data-tab="pw" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg><span>Password Login</span></button><button class="tab" data-tab="face" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><span>Face Login</span></button></div>
<form id="pwForm" class="pane" autocomplete="off" novalidate><h2>Welcome Back</h2><p class="sub">Please sign in to your account</p>
<label>USERNAME</label><div class="inp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><input id="u" name="username" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
<label>PASSWORD</label><div class="inp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><input id="p" name="password" type="password" placeholder="password" autocomplete="off"></div>
<div class="err" id="err" hidden></div><button class="go" id="go" type="submit">Log in</button></form>
<form id="faceForm" class="pane fbox" hidden novalidate><label>USERNAME</label><div class="inp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><input id="fu" type="text" placeholder="Enter your username" autocomplete="off"></div>
<button class="go dim" id="proceed" type="submit" disabled>Proceed</button><div class="pill"><i></i>Camera not supported in this browser</div><div class="ring"><span></span></div></form></div>
<a class="forgot" href="${D.BASE}/login/forgot_password.php">Forgot password</a></div></div>
<div class="mback" id="faceHelp"><div class="fmodal"><div class="fh"><div><b>Face Login Mandatory Settings</b><p>Common issues and solutions for face recognition login</p></div><button class="fx" data-close aria-label="Close">&times;</button></div>
<div class="fb"><div class="fbi"><p>Enable camera access for your TOOFAAN site:</p><ol><li>Open your browser and In the <b>address bar</b>, type or paste
<div class="kv">Chrome: <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code></div><div class="kv">Brave: <code>brave://flags/#unsafely-treat-insecure-origin-as-secure</code></div><div class="kv">Edge: <code>edge://flags/#unsafely-treat-insecure-origin-as-secure</code></div><b>Press Enter</b></li>
<li>Find <b>Insecure origins treated as secure</b> and set to <b>Enabled</b>.</li><li>Add your college TOOFAAN IPs (comma-separated):<div class="kv">KMIT: <code>http://10.11.52.100,http://10.11.52.100:541,http://10.11.1.19</code></div>
<img class="flagimg" src="${ASSET}/img/flags.png" alt="Chrome flag: Insecure origins treated as secure" width="688" height="187"></li>
<li>Restart the browser, open the site, and click <b>Allow</b> for camera.</li></ol><p>If the camera still does not start, close any other app that may be using it and reload this page.</p></div></div>
<div class="ff"><button class="go sm" data-close type="button">Close</button></div></div></div>
<div class="mback" id="stuck"><div class="fmodal" style="max-width:440px"><div class="fh"><div><b>Forgot password</b></div><button class="fx" data-close>&times;</button></div><div class="fb"><p>Please contact your coordinator to reset your password.</p></div><div class="ff"><button class="go sm" data-close type="button">OK</button></div></div></div>
<script src="${ASSET}/portal.js"></script></body></html>`;
}

module.exports = { pages, login, esc };
