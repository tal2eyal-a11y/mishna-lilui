'use strict';

const { nextYahrzeit } = require('./hebrew');
const catalog = require('./catalog');

const TZ = process.env.REMINDER_TZ || 'Asia/Jerusalem';
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function localParts(date) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hour12: false, weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });
  const p = {};
  for (const part of fmt.formatToParts(date)) p[part.type] = part.value;
  return {
    dateKey: `${p.year}-${p.month}-${p.day}`,
    time: `${String(Number(p.hour)).padStart(2, '0')}:${p.minute}`,
    weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday)
  };
}

function pad(n) { return String(n).padStart(2, '0'); }

function computeDue({ reminders, projects, progress, now = new Date() }) {
  const local = localParts(now);
  const out = [];
  for (const r of reminders) {
    if (!r.enabled) continue;
    if (local.time < (r.time || '00:00')) continue;
    const project = projects.find(p => p.id === r.projectId);
    if (!project) continue;

    const mine = (progress || []).filter(x => x.phone === r.phone && x.projectId === r.projectId && x.done);
    let match = false, title = '', body = '';

    if (r.kind === 'daily') {
      match = true;
      title = 'זמן ללמוד משניות';
      body = `הגיע הזמן ${r.time}. ${mine.length} משניות כבר נלמדו בפרויקט »${project.title || project.niftar}«.`;
    } else if (r.kind === 'weekly') {
      match = local.weekday === Number(r.weekday || 0);
      title = 'סיכום שבועי של הלימוד';
      body = `עד כה נלמדו ${mine.length} משניות מתוך ${catalog.catalog().total}.`;
    } else if (r.kind === 'target') {
      match = local.dateKey === project.targetDate;
      title = 'הגיע יום היעד לסיום השס';
      body = `נלמדו ${mine.length} מתוך ${catalog.catalog().total} משניות.`;
    } else if (r.kind === 'yahrzeit') {
      const next = nextYahrzeit(project.yahrzeit, now);
      match = !!next && localParts(next).dateKey === local.dateKey;
      title = 'יום היארצייט';
      body = `לעילוי נשמת ${project.niftar || project.title}. נלמדו ${mine.length} משניות.`;
    } else if (r.kind === 'completion') {
      match = mine.length >= catalog.catalog().total;
      title = 'סיימת את כל השס!';
      body = `${mine.length} משניות נלמדו לעילוי נשמת ${project.niftar || project.title}.`;
    }

    if (!match) continue;
    out.push({
      key: r.kind === 'completion' ? `completion:${r.projectId}:${r.phone}` : `${r.id}:${local.dateKey}`,
      phone: r.phone,
      projectId: r.projectId,
      kind: r.kind,
      title,
      body,
      created: new Date().toISOString()
    });
  }
  return out;
}

function icsEscape(s) { return String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); }
function icsDateTime(date, time) {
  const [h, m] = String(time || '20:30').split(':').map(Number);
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(h || 0)}${pad(m || 0)}00`;
}
function icsStamp() {
  const d = new Date();
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function buildIcs(project, reminders, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'PRODID:-//Mishna Lilui//Mishnayot Tracker//HE', 'X-WR-CALNAME:משניות לע"נ'];
  const stamp = icsStamp();
  const total = catalog.catalog().total;
  for (const r of reminders.filter(x => x.enabled)) {
    if (r.projectId !== project.id) continue;
    const time = r.time || '20:30';
    let start, rrule = '';
    if (r.kind === 'daily') {
      start = now; rrule = 'FREQ=DAILY';
    } else if (r.kind === 'weekly') {
      const wd = Number(r.weekday || 0);
      const diff = (wd - now.getDay() + 7) % 7;
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
      rrule = `FREQ=WEEKLY;BYDAY=${WEEKDAYS[wd]}`;
    } else if (r.kind === 'target' && project.targetDate) {
      const [y, m, d] = project.targetDate.split('-').map(Number);
      start = new Date(y, m - 1, d);
    } else if (r.kind === 'yahrzeit') {
      start = nextYahrzeit(project.yahrzeit, now) || now;
      rrule = 'FREQ=YEARLY';
    } else {
      start = now;
    }

    const summary = r.kind === 'yahrzeit' ? `יארצייט — ${project.niftar || project.title}`
      : r.kind === 'target' ? 'סיום השס — יעד'
      : `לימוד משניות — ${project.title || project.niftar}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@mishna-lilui`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDateTime(start, time)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(`עד כה נלמדו ${total} משניות בסיום. ${r.body || ''}`)}`
    );
    if (rrule) lines.push(`RRULE:${rrule}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

module.exports = { computeDue, buildIcs, localParts };
