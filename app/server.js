#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { readJson, writeJson } = require('./lib/store');
const auth = require('./lib/auth');
const catalogLib = require('./lib/catalog');
const sefaria = require('./lib/sefaria');
const hebrew = require('./lib/hebrew');
const reminderLib = require('./lib/reminders');

const PORT = Number(process.env.PORT || 8788);
const PUBLIC_DIR = path.join(__dirname, 'public');
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 60 * 1000;
let apiKey = process.env.NVIDIA_API_KEY || '';
let keySource = apiKey ? 'env' : '';
const callTimes = [];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg'
};

function sendJson(res, code, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}
function sendError(res, code, message) { sendJson(res, code, { error: message }); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 1024 * 1024) { reject(new Error('הגוף גדול מדי')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { reject(new Error('JSON לא תקין')); }
    });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR + path.sep) && full !== PUBLIC_DIR) return sendError(res, 403, 'אין הרשאה');
  let stat;
  try { stat = fs.statSync(full); } catch (_) { return sendError(res, 404, 'לא נמצא'); }
  if (!stat.isFile()) return sendError(res, 404, 'לא נמצא');
  const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(full).pipe(res);
}

function isAdmin(phone) {
  const u = auth.findUser(phone);
  return !!(u && u.role === 'admin');
}
function canAccess(phone, project) {
  return !!project && (project.createdBy === phone || (project.members || []).includes(phone) || isAdmin(phone));
}
function getProject(id, phone) {
  const p = readJson('projects', []).find(x => x.id === id);
  if (!p) throw Object.assign(new Error('פרויקט לא נמצא'), { status: 404 });
  if (!canAccess(phone, p)) throw Object.assign(new Error('אין הרשאה לפרויקט'), { status: 403 });
  return p;
}

function dateOnly(s) { return String(s || '').slice(0, 10); }

function buildReport(project, phone) {
  const rows = readJson('progress', []).filter(x => x.projectId === project.id);
  const mineRows = rows.filter(x => x.phone === phone && x.done);
  const doneRefs = new Set(rows.filter(x => x.done).map(x => x.ref));
  const total = catalogLib.catalog().total || 1;
  const mine = mineRows.length;
  const group = doneRefs.size;
  const byOrder = catalogLib.catalog().orders.map(o => {
    const refs = o.tractates.flatMap(t => t.chapters.flatMap((c, i) =>
      Array.from({ length: c.count }, (_, j) => `${t.id}:${i + 1}:${j + 1}`)));
    return {
      n: o.n, he: o.he, total: refs.length,
      mine: refs.filter(r => mineRows.some(x => x.ref === r)).length,
      group: refs.filter(r => doneRefs.has(r)).length
    };
  });
  const byTractate = catalogLib.tractates().map(t => ({
    id: t.id, he: t.he, orderHe: t.orderHe, total: t.count,
    mine: mineRows.filter(x => x.ref.startsWith(t.id + ':')).length
  }));
  const days = {};
  for (const r of mineRows) { const k = dateOnly(r.doneAt); if (k) days[k] = (days[k] || 0) + 1; }
  const byDay = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    byDay.push({ date: k, count: days[k] || 0 });
  }
  let remainingDays = null;
  if (project.targetDate) {
    const target = new Date(project.targetDate + 'T23:59:59');
    remainingDays = Math.ceil((target.getTime() - Date.now()) / 86400000);
  }
  const nextYahrzeit = project.yahrzeit ? hebrew.nextYahrzeit(project.yahrzeit) : null;
  return {
    projectId: project.id, total, mine, group,
    percent: Math.round(mine / total * 1000) / 10,
    groupPercent: Math.round(group / total * 1000) / 10,
    byOrder, byTractate, byDay, remainingDays,
    nextYahrzeit: nextYahrzeit ? {
      date: `${nextYahrzeit.getFullYear()}-${String(nextYahrzeit.getMonth() + 1).padStart(2, '0')}-${String(nextYahrzeit.getDate()).padStart(2, '0')}`,
      label: hebrew.formatHebrewDate(nextYahrzeit, project.yahrzeit)
    } : null,
    paceNeeded: remainingDays && remainingDays > 0 ? Math.ceil((total - mine) / remainingDays) : null
  };
}

function projectPayload(p, phone) {
  return { ...p, stats: buildReport(p, phone) };
}

function mePayload(phone) {
  const user = auth.findUser(phone);
  const projects = readJson('projects', []).filter(p => canAccess(phone, p)).map(p => projectPayload(p, phone));
  return { phone, role: (user && user.role) || 'member', displayName: (user && user.displayName) || '', projects };
}

function checkReminders() {
  const due = reminderLib.computeDue({
    reminders: readJson('reminders', []),
    projects: readJson('projects', []),
    progress: readJson('progress', [])
  });
  if (!due.length) return 0;
  const notifications = readJson('notifications', []);
  const known = new Set(notifications.map(n => n.key));
  let added = 0;
  for (const n of due) {
    if (known.has(n.key)) continue;
    notifications.push(n); known.add(n.key); added++;
  }
  if (added) writeJson('notifications', notifications);
  return added;
}

function csvCell(v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }
function reportCsv(project, phone) {
  const report = buildReport(project, phone);
  const done = readJson('progress', []).filter(x => x.projectId === project.id && x.phone === phone && x.done);
  const lines = ['ref,משנה,מסכת,תאריך סימון'];
  for (const r of done.sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)))) {
    const p = catalogLib.parseRef(r.ref);
    const t = p && catalogLib.getTractate(p.id);
    lines.push([r.ref, catalogLib.label(r.ref), t ? t.he : '', r.doneAt].map(csvCell).join(','));
  }
  lines.push('', ['סה"כ נלמדו', report.mine, 'מתוך', report.total].map(csvCell).join(','));
  return '\ufeff' + lines.join('\r\n');
}

async function askModel(model, prompt) {
  const now = Date.now();
  while (callTimes.length && callTimes[0] <= now - RATE_WINDOW_MS) callTimes.shift();
  if (callTimes.length >= RATE_LIMIT) throw new Error('הגעת למגבלת 40 בקשות בדקה. נסו בעוד דקה.');
  callTimes.push(now);
  const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'אתה עוזר לימוד משניות. ענה בעברית, בקצרה ובדיוק. החזר JSON תקין לפי הסכימה כשנדרש.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2, top_p: 0.95, max_tokens: 700, stream: false
    }),
    signal: AbortSignal.timeout(60000)
  });
  const raw = await response.text();
  if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + raw.slice(0, 300));
  const data = JSON.parse(raw);
  return String((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '');
}

const FREE_MODELS = [
  { id: 'nvidia/nemotron-3.5-bolt-e4b', label: 'Nemotron 3.5 Bolt — שאלות וטקסט' },
  { id: 'nvidia/nemotron-3-nano-30b-a3b', label: 'Nemotron Nano — מהיר וקל' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B — הסברים וחשיבה' },
  { id: 'mistralai/mistral-small-24b-instruct', label: 'Mistral Small — ניסוח וסיכום' }
];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method;
  try {
    if (pathname === '/api/health' && method === 'GET')
      return sendJson(res, 200, { ok: true, time: new Date().toISOString(), total: catalogLib.catalog().total });

    if (pathname === '/api/config' && method === 'GET')
      return sendJson(res, 200, {
        total: catalogLib.catalog().total,
        months: hebrew.months(),
        hebrewSupport: hebrew.hasHebcal,
        tz: process.env.REMINDER_TZ || 'Asia/Jerusalem'
      });
    if (pathname === '/api/catalog' && method === 'GET') return sendJson(res, 200, catalogLib.catalog());
    if (pathname === '/api/text' && method === 'GET') {
      const text = await sefaria.getText(url.searchParams.get('ref'));
      return sendJson(res, 200, text);
    }

    if (pathname === '/api/register' && method === 'POST') {
      const b = await readBody(req);
      const phone = auth.normalizePhone(b.phone);
      const password = String(b.password || '');
      if (phone.length < 9 || phone.length > 15) throw new Error('מספר טלפון לא תקין');
      if (password.length < 6) throw new Error('סיסמה חייבת להכיל לפחות 6 תווים');
      const users = readJson('users', []);
      if (users.some(u => u.phone === phone)) throw new Error('המספר כבר רשום. היכנסו במקום זאת.');
      const salt = crypto.randomBytes(16).toString('base64');
      users.push({
        phone, salt,
        hash: auth.hashPassword(password, salt, 'sha256'),
        algo: 'sha256', role: users.length === 0 ? 'admin' : 'member',
        displayName: String(b.displayName || '').slice(0, 80),
        created: new Date().toISOString()
      });
      writeJson('users', users);
      auth.setSession(res, phone);
      return sendJson(res, 200, mePayload(phone));
    }

    if (pathname === '/api/login' && method === 'POST') {
      const b = await readBody(req);
      const phone = auth.normalizePhone(b.phone);
      const user = auth.findUser(phone);
      if (!user || !auth.passwordMatches(user, String(b.password || ''))) throw new Error('מספר או סיסמה שגויים');
      auth.setSession(res, phone);
      return sendJson(res, 200, mePayload(phone));
    }
    if (pathname === '/api/logout' && method === 'POST') {
      auth.clearSession(req, res);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/me' && method === 'GET') {
      const phone = auth.requirePhone(req);
      checkReminders();
      return sendJson(res, 200, mePayload(phone));
    }

    if (pathname === '/api/projects' && method === 'GET') {
      const phone = auth.requirePhone(req);
      return sendJson(res, 200, { projects: mePayload(phone).projects });
    }
    if (pathname === '/api/projects' && method === 'POST') {
      const phone = auth.requirePhone(req);
      const b = await readBody(req);
      const title = String(b.title || '').trim().slice(0, 120);
      if (!title) throw new Error('ציינו שם לפרויקט');
      const projects = readJson('projects', []);
      const project = {
        id: crypto.randomBytes(6).toString('hex'),
        title, niftar: String(b.niftar || '').trim().slice(0, 120),
        targetDate: /^\d{4}-\d{2}-\d{2}$/.test(b.targetDate) ? b.targetDate : null,
        yahrzeit: b.yahrzeit && b.yahrzeit.day && b.yahrzeit.month
          ? { day: Math.min(30, Math.max(1, Number(b.yahrzeit.day))), month: String(b.yahrzeit.month).slice(0, 20) }
          : null,
        createdBy: phone, members: [], created: new Date().toISOString()
      };
      projects.push(project);
      writeJson('projects', projects);
      return sendJson(res, 200, { project: projectPayload(project, phone) });
    }

    let m;
    if ((m = pathname.match(/^\/api\/projects\/([a-f0-9]+)$/))) {
      const phone = auth.requirePhone(req);
      const project = getProject(m[1], phone);
      if (method === 'GET') return sendJson(res, 200, { project: projectPayload(project, phone) });
      if (method === 'POST') {
        if (project.createdBy !== phone) throw Object.assign(new Error('רק היוצר יכול לערוך'), { status: 403 });
        const b = await readBody(req);
        if (b.title !== undefined) project.title = String(b.title || '').trim().slice(0, 120);
        if (b.niftar !== undefined) project.niftar = String(b.niftar || '').trim().slice(0, 120);
        if (b.targetDate !== undefined) project.targetDate = /^\d{4}-\d{2}-\d{2}$/.test(b.targetDate) ? b.targetDate : null;
        if (b.yahrzeit !== undefined) project.yahrzeit = b.yahrzeit && b.yahrzeit.day && b.yahrzeit.month
          ? { day: Math.min(30, Math.max(1, Number(b.yahrzeit.day))), month: String(b.yahrzeit.month).slice(0, 20) } : null;
        writeJson('projects', readJson('projects', []).map(p => p.id === project.id ? project : p));
        return sendJson(res, 200, { project: projectPayload(project, phone) });
      }
    }
    if ((m = pathname.match(/^\/api\/projects\/([a-f0-9]+)\/members$/)) && method === 'POST') {
      const phone = auth.requirePhone(req);
      const project = getProject(m[1], phone);
      if (project.createdBy !== phone && !isAdmin(phone)) throw Object.assign(new Error('אין הרשאה'), { status: 403 });
      const b = await readBody(req);
      const add = auth.normalizePhone(b.phone);
      if (add.length < 9 || add.length > 15) throw new Error('מספר טלפון לא תקין');
      if (!auth.findUser(add)) throw new Error('המשתמש צריך להירשם קודם לאפליקציה');
      project.members = project.members || [];
      if (!project.members.includes(add) && add !== project.createdBy) project.members.push(add);
      writeJson('projects', readJson('projects', []).map(p => p.id === project.id ? project : p));
      return sendJson(res, 200, { project: projectPayload(project, phone) });
    }

    if (pathname === '/api/progress' && method === 'GET') {
      const phone = auth.requirePhone(req);
      const project = getProject(url.searchParams.get('projectId'), phone);
      const done = {};
      for (const r of readJson('progress', []).filter(x => x.phone === phone && x.projectId === project.id && x.done))
        done[r.ref] = r.doneAt;
      return sendJson(res, 200, { done, stats: buildReport(project, phone) });
    }
    if (pathname === '/api/progress' && method === 'POST') {
      const phone = auth.requirePhone(req);
      const b = await readBody(req);
      const project = getProject(b.projectId, phone);
      const ref = String(b.ref || '');
      if (!catalogLib.isValidRef(ref)) throw new Error('משנה לא תקינה');
      const all = readJson('progress', []).filter(x => !(x.phone === phone && x.projectId === project.id && x.ref === ref));
      if (b.done) all.push({ phone, projectId: project.id, ref, done: true, doneAt: new Date().toISOString() });
      writeJson('progress', all);
      return sendJson(res, 200, { stats: buildReport(project, phone) });
    }

    if (pathname === '/api/report' && method === 'GET') {
      const phone = auth.requirePhone(req);
      const project = getProject(url.searchParams.get('projectId'), phone);
      if (url.searchParams.get('format') === 'csv') {
        const body = Buffer.from(reportCsv(project, phone), 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': body.length,
          'Content-Disposition': 'attachment; filename="mishna-report.csv"'
        });
        return res.end(body);
      }
      return sendJson(res, 200, buildReport(project, phone));
    }

    if (pathname === '/api/reminders' && method === 'GET') {
      const phone = auth.requirePhone(req);
      const pid = url.searchParams.get('projectId');
      const reminders = readJson('reminders', []).filter(r => r.phone === phone && (!pid || r.projectId === pid));
      return sendJson(res, 200, { reminders });
    }
    if (pathname === '/api/reminders' && method === 'POST') {
      const phone = auth.requirePhone(req);
      const b = await readBody(req);
      const project = getProject(b.projectId, phone);
      const kind = String(b.kind || '');
      if (!['daily', 'weekly', 'target', 'yahrzeit', 'completion'].includes(kind)) throw new Error('סוג תזכורת לא תקין');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) throw new Error('שעה לא תקינה');
      const reminders = readJson('reminders', []);
      const item = {
        id: b.id && reminders.some(r => r.id === b.id) ? String(b.id) : crypto.randomBytes(6).toString('hex'),
        phone, projectId: project.id, kind, time: b.time,
        weekday: Math.min(6, Math.max(0, Number(b.weekday || 0))),
        channel: b.channel === 'ics' ? 'ics' : 'inapp',
        enabled: b.enabled !== false,
        updated: new Date().toISOString()
      };
      const out = reminders.filter(r => r.id !== item.id); out.push(item);
      writeJson('reminders', out);
      return sendJson(res, 200, { reminder: item });
    }
    if (pathname === '/api/reminders' && method === 'DELETE') {
      const phone = auth.requirePhone(req);
      const id = url.searchParams.get('id');
      writeJson('reminders', readJson('reminders', []).filter(r => !(r.id === id && r.phone === phone)));
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/notifications' && method === 'GET') {
      const phone = auth.requirePhone(req);
      checkReminders();
      const all = readJson('notifications', []).filter(n => n.phone === phone);
      return sendJson(res, 200, { notifications: all.slice(-50).reverse() });
    }
    if (pathname === '/api/notifications/read' && method === 'POST') {
      const phone = auth.requirePhone(req);
      const b = await readBody(req);
      const ids = Array.isArray(b.ids) ? b.ids : [];
      const all = readJson('notifications', []);
      for (const n of all) if (n.phone === phone && ids.includes(n.key)) n.read = true;
      writeJson('notifications', all);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/calendar' && method === 'GET') {
      const phone = auth.requirePhone(req);
      const project = getProject(url.searchParams.get('projectId'), phone);
      const ics = reminderLib.buildIcs(project, readJson('reminders', []).filter(r => r.phone === phone));
      const body = Buffer.from(ics, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8', 'Content-Length': body.length,
        'Content-Disposition': 'attachment; filename="mishna-reminders.ics"'
      });
      return res.end(body);
    }

    if (pathname === '/api/key/status' && method === 'GET') return sendJson(res, 200, { set: !!apiKey, source: keySource });
    if (pathname === '/api/key' && method === 'POST') {
      auth.requirePhone(req);
      const b = await readBody(req);
      const key = String(b.key || '').trim();
      if (!key.startsWith('nvapi-')) throw new Error('המפתח חייב להתחיל ב־nvapi-');
      apiKey = key; keySource = 'session';
      return sendJson(res, 200, { set: true, source: keySource });
    }
    if (pathname === '/api/models' && method === 'GET') return sendJson(res, 200, { models: FREE_MODELS });
    if (pathname === '/api/ask' && method === 'POST') {
      auth.requirePhone(req);
      if (!apiKey) throw new Error('אין מפתח NVIDIA מחובר (זהירות: אופציונלי)');
      const b = await readBody(req);
      const model = String(b.model || FREE_MODELS[0].id);
      const prompt = String(b.prompt || '');
      if (!/^[a-zA-Z0-9_.\/-]{2,100}$/.test(model)) throw new Error('מודל לא תקין');
      if (!prompt.trim() || prompt.length > 2000) throw new Error('השאלה חייבת להיות בין 1 ל־2000 תווים');
      const ref = b.ref;
      if (ref && catalogLib.isValidRef(ref)) {
        const text = await sefaria.getText(ref);
        return sendJson(res, 200, { answer: await askModel(model, `המשנה: ${text.he}\n\n${prompt}`), model });
      }
      return sendJson(res, 200, { answer: await askModel(model, prompt), model });
    }

    if (method === 'GET' || method === 'HEAD') return serveStatic(req, res, pathname);
    return sendError(res, 404, 'לא נמצא');
  } catch (err) {
    if (!res.headersSent) return sendError(res, err.status || 400, String(err.message || err));
    res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`משניות לע\"נ מאזין על http://0.0.0.0:${PORT}`);
  console.log(`אינדקס משניות: ${catalogLib.catalog().total}`);
  console.log(`מפתח NVIDIA: ${apiKey ? 'מחובר (' + keySource + ')' : 'לא מחובר (אופציונלי)'}`);
});
