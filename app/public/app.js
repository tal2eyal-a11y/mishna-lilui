'use strict';

(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const state = {
    me: null, config: null, catalog: null, projectId: null,
    done: {}, report: null, tab: 'study',
    view: { level: 'orders' }, deferredPrompt: null
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('שגיאה ' + res.status));
    return data;
  }

  let toastTimer = null;
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 4200);
  }

  function project() {
    return (state.me && state.me.projects || []).find(p => p.id === state.projectId) || null;
  }

  function tractates() {
    if (!state.catalog) return [];
    return state.catalog.orders.flatMap(o => o.tractates.map(t => ({ ...t, orderN: o.n, orderHe: o.he })));
  }

  function tractate(id) { return tractates().find(t => t.id === id); }

  function countDone(prefix) {
    return Object.keys(state.done).filter(ref => ref.startsWith(prefix)).length;
  }

  function fillMonths(select) {
    if (!select || !state.config) return;
    select.innerHTML = '<option value="">ללא יארצייט</option>' +
      state.config.months.map(m => `<option value="${esc(m.he)}">${esc(m.he)}</option>`).join('');
  }

  // ---------- כניסה ----------
  let registering = false;
  function showAuth() {
    $('#authScreen').classList.remove('hidden');
    $('#mainScreen').classList.add('hidden');
    $('#logoutBtn').classList.add('hidden');
    $('#projectSelect').classList.add('hidden');
  }

  async function submitAuth(e) {
    e.preventDefault();
    const body = {
      phone: $('#authPhone').value.trim(),
      password: $('#authPassword').value
    };
    if (registering) body.displayName = $('#authName').value.trim();
    try {
      const me = await api(registering ? '/api/register' : '/api/login', {
        method: 'POST', body: JSON.stringify(body)
      });
      $('#authPassword').value = '';
      await loggedIn(me);
    } catch (err) { toast(err.message); }
  }

  async function loggedIn(me) {
    state.me = me;
    $('#authScreen').classList.add('hidden');
    $('#mainScreen').classList.remove('hidden');
    $('#logoutBtn').classList.remove('hidden');
    const select = $('#projectSelect');
    select.innerHTML = me.projects.map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('');
    select.classList.toggle('hidden', me.projects.length < 2);
    if (!me.projects.length) {
      $('#onboarding').classList.remove('hidden');
      $('#appArea').classList.add('hidden');
      return;
    }
    $('#onboarding').classList.add('hidden');
    $('#appArea').classList.remove('hidden');
    const saved = localStorage.getItem('mishna-project');
    const id = me.projects.some(p => p.id === saved) ? saved : me.projects[0].id;
    await selectProject(id);
    checkNotifications();
  }

  async function selectProject(id) {
    state.projectId = id;
    localStorage.setItem('mishna-project', id);
    $('#projectSelect').value = id;
    try {
      const data = await api('/api/progress?projectId=' + encodeURIComponent(id));
      state.done = data.done;
      state.report = data.stats;
      state.view = { level: 'orders' };
      renderAll();
    } catch (err) { toast(err.message); }
  }

  async function logout() {
    await api('/api/logout', { method: 'POST' });
    state.me = null; state.projectId = null; state.done = {};
    showAuth();
  }

  // ---------- לימוד ----------
  function crumbsHtml() {
    const v = state.view;
    const parts = [{ label: 'סדרים', level: 'orders' }];
    if (v.orderN) parts.push({ label: 'סדר ' + v.orderN, level: 'tractates' });
    if (v.id) parts.push({ label: tractate(v.id) ? tractate(v.id).he : v.id, level: 'chapters' });
    if (v.chapter) parts.push({ label: 'פרק ' + v.chapter, level: 'mishnas' });
    if (v.ref) parts.push({ label: 'משנה', level: 'reader' });
    return parts.map((p, i) => (i ? '<span class="sep">›</span>' : '') +
      `<button data-go="${p.level}">${esc(p.label)}</button>`).join('');
  }

  function renderStudy() {
    $('#crumbs').innerHTML = crumbsHtml();
    const box = $('#studyContent');
    const v = state.view;
    if (v.level === 'orders') return renderOrders(box);
    if (v.level === 'tractates') return renderTractates(box, v.orderN);
    if (v.level === 'chapters') return renderChapters(box, v.id);
    if (v.level === 'mishnas') return renderMishnas(box, v.id, v.chapter);
    if (v.level === 'reader') return renderReader(box, v.ref);
  }

  function renderOrders(box) {
    const orders = state.catalog.orders;
    box.innerHTML = '<div class="grid-cards">' + orders.map(o => {
      const s = (state.report && state.report.byOrder.find(x => x.n === o.n)) || { total: 0, mine: 0 };
      const pct = s.total ? Math.round(s.mine / s.total * 100) : 0;
      return `<button class="tile" data-go-order="${o.n}">
        <span class="num">סדר ${o.n}</span>
        <span class="name">${esc(o.he)}</span>
        <span class="mini">${s.mine} / ${s.total} משניות</span>
        <span class="bar"><i style="width:${pct}%"></i></span>
      </button>`;
    }).join('') + '</div>';
  }

  function renderTractates(box, orderN) {
    const term = ($('#searchTractates').value || '').trim();
    const list = tractates().filter(t => t.orderN === orderN && (!term || t.he.includes(term) || t.id.includes(term)));
    box.innerHTML = '<div class="list">' + (list.length ? list.map(t => {
      const mine = countDone(t.id + ':');
      const pct = t.count ? Math.round(mine / t.count * 100) : 0;
      return `<button class="row" data-go-tractate="${esc(t.id)}">
        <span class="grow"><span class="title">${esc(t.he)}</span>
        <span class="sub">${mine} / ${t.count} משניות</span>
        <span class="bar"><i style="width:${pct}%"></i></span></span>
        <span class="btn ghost small">פתיחה</span>
      </button>`;
    }).join('') : '<div class="card muted">לא נמצאה מסכת</div>') + '</div>';
  }

  function renderChapters(box, id) {
    const t = tractate(id);
    if (!t) return;
    box.innerHTML = '<div class="grid-cards">' + t.chapters.map(c => {
      const mine = countDone(id + ':' + c.n + ':');
      const pct = c.count ? Math.round(mine / c.count * 100) : 0;
      return `<button class="tile" data-go-chapter="${c.n}">
        <span class="num">פרק</span><span class="name">${c.n}</span>
        <span class="mini">${mine} / ${c.count}</span>
        <span class="bar"><i style="width:${pct}%"></i></span>
      </button>`;
    }).join('') + '</div>';
  }

  function renderMishnas(box, id, chapter) {
    const t = tractate(id);
    if (!t) return;
    const c = t.chapters[chapter - 1];
    if (!c) return;
    const rows = [];
    for (let i = 1; i <= c.count; i++) {
      const ref = `${id}:${chapter}:${i}`;
      const done = !!state.done[ref];
      rows.push(`<div class="row mishna-row ${done ? 'done' : ''}" data-open="${ref}">
        <button class="check ${done ? 'done' : ''}" data-toggle="${ref}" aria-label="סימון משנה">✓</button>
        <span class="grow"><span class="title">משנה ${i}</span>
        <span class="sub">${done ? 'נלמדה' : 'טרם נלמדה'} — לחצו לקריאה</span></span>
        <span>‹</span>
      </div>`);
    }
    box.innerHTML = '<div class="list">' + rows.join('') + '</div>';
  }

  async function renderReader(box, ref) {
    if (!ref) return;
    const t = tractate(ref.split(':')[0]);
    box.innerHTML = `<div class="reader">
      <div class="reader-head"><h2>${esc(t ? t.he : ref)} — משנה ${esc(ref.split(':')[2])}</h2>
      <button class="btn ghost small" data-go="mishnas">לרשימה</button></div>
      <div class="hebrew-text" id="readerText">טוען טקסט...</div>
      <div class="source" id="readerSource"></div>
      <div class="reader-actions">
        <button class="btn ghost" data-nav="prev">קודמת</button>
        <button class="btn ${state.done[ref] ? 'ghost' : 'primary'}" id="readerDone">${state.done[ref] ? '✓ נלמדה — ביטול' : '✓ סיימתי את המשנה'}</button>
        <button class="btn ghost" data-nav="next">הבאה</button>
      </div>
    </div>`;
    const token = ref;
    let he = null, cached = false, source = '';
    try {
      const local = localStorage.getItem('mishna-text:' + ref);
      if (local) { he = local; cached = true; }
      else {
        const data = await api('/api/text?ref=' + encodeURIComponent(ref));
        he = data.he; source = data.source || 'Sefaria';
        if (he) localStorage.setItem('mishna-text:' + ref, he);
      }
    } catch (err) { he = 'לא ניתן לטעון את הטקסט כרגע. אפשר לנסות שוב כשיש אינטרנט.'; }
    if (state.view.ref !== token) return;
    const el = $('#readerText');
    if (el) el.textContent = he || '';
    const src = $('#readerSource');
    if (src) src.textContent = (cached ? 'טקסט מהמטמון המקומי · ' : '') + (source || 'מקור: Sefaria');
  }

  async function toggleDone(ref) {
    try {
      const data = await api('/api/progress', {
        method: 'POST',
        body: JSON.stringify({ projectId: state.projectId, ref, done: !state.done[ref] })
      });
      state.report = data.stats;
      if (state.done[ref]) delete state.done[ref];
      else state.done[ref] = new Date().toISOString();
      renderStudy(); renderReport();
      toast('הסימון נשמר');
    } catch (err) { toast(err.message); }
  }

  function neighbor(direction) {
    const ref = state.view.ref;
    if (!ref) return null;
    const list = tractates();
    let flat = [];
    for (const t of list) for (let c = 1; c <= t.chapters.length; c++)
      for (let i = 1; i <= t.chapters[c - 1].count; i++) flat.push(`${t.id}:${c}:${i}`);
    const idx = flat.indexOf(ref);
    return idx < 0 ? null : flat[idx + direction] || null;
  }

  // ---------- דוח ----------
  function renderReport() {
    const r = state.report;
    if (!r) return;
    const p = project();
    const card = (label, value) => `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
    const maxDay = Math.max(1, ...r.byDay.map(d => d.count));
    $('#reportContent').innerHTML = `
      <div class="card">
        <h2>${esc(p ? p.title : 'דוח לימוד')}</h2>
        <div class="stat-grid">
          <div class="stat ring"><div class="pct" style="--p:${r.percent}"><span>${r.percent}%</span></div><span>התקדמות אישית</span></div>
          ${card('משניות שנלמדו', r.mine)}
          ${card('מתוך', r.total)}
          ${card('נלמדו בפרויקט', r.group)}
          ${card('ימים ליעד', r.remainingDays == null ? '—' : r.remainingDays)}
          ${card('קצב נדרש ביום', r.paceNeeded == null ? '—' : r.paceNeeded)}
        </div>
        <p class="muted">${r.nextYahrzeit ? `היארצייט הבא: ${esc(r.nextYahrzeit.label)} (${esc(r.nextYahrzeit.date)})` : 'לא הוגדר יארצייט'}
        ${p && p.targetDate ? ` · יעד סיום: ${esc(p.targetDate)}` : ''}</p>
        <div class="export-row">
          <a class="btn ghost" href="/api/report?projectId=${encodeURIComponent(r.projectId)}&format=csv" download>הורדת דוח CSV</a>
          <button class="btn ghost" id="printReport">הדפסה / PDF</button>
        </div>
      </div>
      <div class="card"><h2>30 הימים האחרונים</h2>
        <div class="chart">${r.byDay.map(d => `<i class="${d.count ? '' : 'zero'}" style="height:${Math.max(2, d.count / maxDay * 100)}%" title="${esc(d.date)}: ${d.count}"></i>`).join('')}</div>
      </div>
      <div class="card"><h2>לפי סדרים</h2><div class="list">${r.byOrder.map(o => `
        <div class="row"><span class="grow"><span class="title">${esc(o.he)}</span>
        <span class="sub">${o.mine} / ${o.total}</span><span class="bar"><i style="width:${o.total ? o.mine / o.total * 100 : 0}%"></i></span></span></div>`).join('')}</div></div>`;
  }

  // ---------- תזכורות ----------
  const kindNames = { daily: 'יומית', weekly: 'שבועית', target: 'יום היעד', yahrzeit: 'יארצייט', completion: 'סיום השס' };

  async function loadReminders() {
    if (!state.projectId) return;
    const data = await api('/api/reminders?projectId=' + encodeURIComponent(state.projectId));
    $('#reminderList').innerHTML = data.reminders.length ? data.reminders.map(r => `
      <div class="row"><span class="grow"><span class="title">${esc(kindNames[r.kind] || r.kind)} — ${esc(r.time)}</span>
      <span class="sub">${r.enabled ? 'פעילה' : 'מושבתת'} · ${r.kind === 'weekly' ? 'יום ' + esc(r.weekday) : 'כל יום/מועד רלוונטי'}</span></span>
      <button class="btn ghost small" data-rem-toggle="${esc(r.id)}">${r.enabled ? 'השבתה' : 'הפעלה'}</button>
      <button class="btn danger small" data-rem-delete="${esc(r.id)}">מחיקה</button></div>`).join('')
      : '<div class="card muted">אין עדיין תזכורות</div>';
    $('#icsLink').href = '/api/calendar?projectId=' + encodeURIComponent(state.projectId);
  }

  async function saveReminder(e) {
    e.preventDefault();
    try {
      await api('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          projectId: state.projectId, kind: $('#remKind').value,
          time: $('#remTime').value, weekday: $('#remWeekday').value
        })
      });
      toast('התזכורת נשמרה');
      await loadReminders();
    } catch (err) { toast(err.message); }
  }

  async function reminderAction(button) {
    const toggle = button.dataset.remToggle, del = button.dataset.remDelete;
    if (toggle) {
      const data = await api('/api/reminders?projectId=' + encodeURIComponent(state.projectId));
      const r = data.reminders.find(x => x.id === toggle);
      if (r) await api('/api/reminders', { method: 'POST', body: JSON.stringify({ ...r, enabled: !r.enabled }) });
    }
    if (del) await api('/api/reminders?id=' + encodeURIComponent(del), { method: 'DELETE' });
    await loadReminders();
  }

  // ---------- חברים ----------
  function renderMembers() {
    const p = project();
    if (!p) return;
    const phones = [p.createdBy, ...(p.members || [])];
    $('#memberList').innerHTML = phones.map(phone => `
      <div class="row"><span class="grow"><span class="title">${esc(phone === state.me.phone ? 'אני' : phone)}</span>
      <span class="sub">${phone === p.createdBy ? 'יוצר הפרויקט' : 'חבר'}</span></span></div>`).join('');
  }

  // ---------- הגדרות ----------
  function renderSettings() {
    const p = project();
    if (!p) return;
    $('#editNiftar').value = p.niftar || '';
    $('#editTitle').value = p.title || '';
    $('#editTarget').value = p.targetDate || '';
    $('#editYom').value = p.yahrzeit ? p.yahrzeit.day : '';
    $('#editMonth').value = p.yahrzeit ? p.yahrzeit.month : '';
  }

  // ---------- התראות ----------
  async function checkNotifications() {
    if (!state.me) return;
    try {
      const data = await api('/api/notifications');
      const unread = data.notifications.filter(n => !n.read);
      for (const n of unread) toast(n.title + ' — ' + n.body);
      if (unread.length) await api('/api/notifications/read', {
        method: 'POST', body: JSON.stringify({ ids: unread.map(n => n.key) })
      });
    } catch (_) { /* שקט */ }
  }

  function renderAll() {
    const p = project();
    $('#projectSub').textContent = p ? `${p.title}${p.niftar ? ' · לעילוי נשמת ' + p.niftar : ''}` : 'לימוד שס שלם, משנה אחר משנה';
    renderStudy(); renderReport(); renderMembers(); renderSettings();
    loadReminders().catch(() => {});
  }

  function installApp() {
    if (state.deferredPrompt) {
      state.deferredPrompt.prompt();
      state.deferredPrompt = null;
      return;
    }
    toast('ב־Android: תפריט הדפדפן → התקן אפליקציה. ב־iPhone: שיתוף → הוסף למסך הבית.');
  }

  // ---------- קישור אירועים ----------
  function bind() {
    $('#authForm').addEventListener('submit', submitAuth);
    $('#toggleAuth').addEventListener('click', () => {
      registering = !registering;
      $('#nameField').classList.toggle('hidden', !registering);
      $('#authTitle').textContent = registering ? 'יצירת חשבון חדש' : 'ברוכים הבאים';
      $('#authSubmit').textContent = registering ? 'יצירת חשבון' : 'כניסה';
      $('#toggleAuth').textContent = registering ? 'כבר יש לי חשבון — כניסה' : 'אני חדש כאן — יצירת חשבון';
    });
    $('#logoutBtn').addEventListener('click', logout);
    $('#projectSelect').addEventListener('change', e => selectProject(e.target.value));

    $$('.tab').forEach(tab => tab.addEventListener('click', () => {
      state.tab = tab.dataset.tab;
      $$('.tab').forEach(t => t.classList.toggle('active', t === tab));
      $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + state.tab));
      if (state.tab === 'report') renderReport();
      if (state.tab === 'reminders') loadReminders().catch(() => {});
    }));

    $('#studyContent').addEventListener('click', e => {
      const toggle = e.target.closest('[data-toggle]');
      if (toggle) { e.stopPropagation(); return toggleDone(toggle.dataset.toggle); }
      const goOrder = e.target.closest('[data-go-order]');
      if (goOrder) { state.view = { level: 'tractates', orderN: Number(goOrder.dataset.goOrder) }; return renderStudy(); }
      const goTractate = e.target.closest('[data-go-tractate]');
      if (goTractate) { state.view = { level: 'chapters', id: goTractate.dataset.goTractate }; return renderStudy(); }
      const goChapter = e.target.closest('[data-go-chapter]');
      if (goChapter) { state.view = { level: 'mishnas', id: state.view.id, chapter: Number(goChapter.dataset.goChapter) }; return renderStudy(); }
      const open = e.target.closest('[data-open]');
      if (open) { state.view = { level: 'reader', ref: open.dataset.open }; return renderStudy(); }
      const nav = e.target.closest('[data-nav]');
      if (nav) { const ref = neighbor(nav.dataset.nav === 'next' ? 1 : -1); if (ref) { state.view = { level: 'reader', ref }; renderStudy(); } else toast('אין משנה נוספת בכיוון הזה'); return; }
      const done = e.target.closest('#readerDone');
      if (done) return toggleDone(state.view.ref);
      const go = e.target.closest('[data-go]');
      if (go) {
        const level = go.dataset.go;
        if (level === 'orders') state.view = { level };
        else if (level === 'tractates') state.view = { level, orderN: state.view.orderN };
        else if (level === 'chapters') state.view = { level, id: state.view.id };
        else if (level === 'mishnas') state.view = { level, id: state.view.id, chapter: state.view.chapter };
        renderStudy();
      }
    });
    $('#studyContent').addEventListener('input', e => {
      if (e.target.id === 'searchTractates' && state.view.level === 'tractates') renderTractates($('#studyContent'), state.view.orderN);
    });
    $('#reportContent').addEventListener('click', e => { if (e.target.id === 'printReport') window.print(); });

    $('#projectForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const data = await api('/api/projects', {
          method: 'POST', body: JSON.stringify({
            title: $('#newTitle').value.trim(), niftar: $('#newNiftar').value.trim(),
            targetDate: $('#newTarget').value,
            yahrzeit: $('#newYom').value ? { day: Number($('#newYom').value), month: $('#newMonth').value } : null
          })
        });
        await loggedIn(await api('/api/me'));
        toast('הפרויקט נוצר');
        return data;
      } catch (err) { toast(err.message); }
    });

    $('#remKind').addEventListener('change', () => $('#weekdayField').classList.toggle('hidden', $('#remKind').value !== 'weekly'));
    $('#reminderForm').addEventListener('submit', saveReminder);
    $('#reminderList').addEventListener('click', e => {
      const b = e.target.closest('[data-rem-toggle], [data-rem-delete]');
      if (b) reminderAction(b).catch(err => toast(err.message));
    });
    $('#memberForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/projects/' + state.projectId + '/members', {
          method: 'POST', body: JSON.stringify({ phone: $('#memberPhone').value })
        });
        $('#memberPhone').value = '';
        state.me = await api('/api/me');
        renderMembers(); toast('החבר נוסף');
      } catch (err) { toast(err.message); }
    });
    $('#editProjectForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/projects/' + state.projectId, {
          method: 'POST', body: JSON.stringify({
            title: $('#editTitle').value.trim(), niftar: $('#editNiftar').value.trim(),
            targetDate: $('#editTarget').value,
            yahrzeit: $('#editYom').value ? { day: Number($('#editYom').value), month: $('#editMonth').value } : null
          })
        });
        state.me = await api('/api/me');
        renderAll(); toast('השינויים נשמרו');
      } catch (err) { toast(err.message); }
    });
    $('#newProjectBtn').addEventListener('click', () => {
      $('#onboarding').classList.remove('hidden');
      $('#appArea').classList.add('hidden');
    });
    $('#connectKey').addEventListener('click', async () => {
      try {
        await api('/api/key', { method: 'POST', body: JSON.stringify({ key: $('#apiKey').value.trim() }) });
        $('#apiKey').value = ''; toast('המפתח חובר לזיכרון השרת');
      } catch (err) { toast(err.message); }
    });
    $('#askBtn').addEventListener('click', async () => {
      try {
        const data = await api('/api/ask', {
          method: 'POST', body: JSON.stringify({ model: $('#askModel').value, ref: state.view.ref, prompt: 'צור שאלת חזרה קצרה על המשנה הזו.' })
        });
        $('#askResult').textContent = data.answer;
        $('#askResult').classList.remove('hidden');
      } catch (err) { toast(err.message); }
    });
    $('#installBtn').addEventListener('click', installApp);
    $('#installBtn2').addEventListener('click', installApp);
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); state.deferredPrompt = e;
      $('#installBtn').classList.remove('hidden');
    });
  }

  async function init() {
    bind();
    try {
      state.config = await api('/api/config');
      state.catalog = await api('/api/catalog');
      fillMonths($('#newMonth'));
      fillMonths($('#editMonth'));
      const models = await api('/api/models');
      $('#askModel').innerHTML = models.models.map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
      await loggedIn(await api('/api/me'));
    } catch (_) { showAuth(); }
    setInterval(checkNotifications, 60000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  document.addEventListener('DOMContentLoaded', init);
})();
