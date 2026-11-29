'use strict';

// המרה בין תאריך עברי לגרגוריאני לצורך יארצייט.
// משתמש בספריית hebcal כשזמינה, ויודע להסתמך על תאריך גרגוריאני שמוזן ידנית כ־fallback.

const MONTHS = [
  { he: 'ניסן', en: 'Nisan', num: 1 },
  { he: 'אייר', en: 'Iyyar', num: 2 },
  { he: 'סיון', en: 'Sivan', num: 3 },
  { he: 'תמוז', en: 'Tammuz', num: 4 },
  { he: 'אב', en: 'Av', num: 5 },
  { he: 'אלול', en: 'Elul', num: 6 },
  { he: 'תשרי', en: 'Tishrei', num: 7 },
  { he: 'חשון', en: 'Cheshvan', num: 8 },
  { he: 'כסלו', en: 'Kislev', num: 9 },
  { he: 'טבת', en: 'Tevet', num: 10 },
  { he: 'שבט', en: 'Shevat', num: 11 },
  { he: 'אדר', en: 'Adar', num: 12 },
  { he: 'אדר ב', en: 'Adar II', num: 13 }
];

let HDate = null;
try { ({ HDate } = require('hebcal')); } catch (_) { /* בלי ספרייה — fallback */ }

function months() { return MONTHS.map(m => ({ he: m.he, num: m.num })); }
function findMonth(value) {
  const s = String(value || '').trim();
  return MONTHS.find(m => m.he === s || m.en === s || m.num === Number(s)) || null;
}

function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

function hebrewYear(date) {
  if (!HDate) return null;
  try { return new HDate(date).getFullYear(); } catch (_) { return null; }
}

function gregorianFromHebrew(day, month, year) {
  if (!HDate) return null;
  const attempts = [
    () => new HDate(day, month.num, year),
    () => new HDate(day, month.en, year)
  ];
  for (const make of attempts) {
    try {
      const hd = make();
      const g = typeof hd.greg === 'function' ? hd.greg() : hd.date;
      if (g instanceof Date && !isNaN(g.getTime())) return g;
    } catch (_) { /* אדר בשנה לא מעוברת וכו' */ }
  }
  return null;
}

function nextYahrzeit(yahrzeit, from = new Date()) {
  if (!yahrzeit) return null;
  const day = Number(yahrzeit.day);
  if (!day || day < 1 || day > 30) return null;

  if (yahrzeit.gregorian) {
    const base = new Date(yahrzeit.gregorian);
    if (isNaN(base.getTime())) return null;
    const candidate = new Date(from.getFullYear(), base.getMonth(), base.getDate());
    return candidate < startOfDay(from) ? new Date(from.getFullYear() + 1, base.getMonth(), base.getDate()) : candidate;
  }

  const month = findMonth(yahrzeit.month);
  if (!month || !HDate) return null;
  const hy = hebrewYear(from) || 5786;
  for (let y = hy - 1; y <= hy + 3; y++) {
    const g = gregorianFromHebrew(day, month, y);
    if (g && g >= startOfDay(from)) return g;
  }
  return null;
}

const ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
function hebrewYearLetters(year) {
  let n = Number(year);
  let out = '';
  if (n >= 5000) { out += "ה'"; n -= 5000; }
  for (const [value, letter] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']]) {
    while (n >= value) { out += letter; n -= value; }
  }
  if (n === 15) out += 'טו';
  else if (n === 16) out += 'טז';
  else {
    while (n >= 10) { out += TENS[Math.floor(n / 10)]; n %= 10; }
    if (n > 0) out += ONES[n];
  }
  return out + '׳';
}

function formatHebrewDate(date, yahrzeit) {
  if (!date) return '';
  const day = yahrzeit && yahrzeit.day ? Number(yahrzeit.day) : date.getDate();
  const month = yahrzeit && findMonth(yahrzeit.month) ? findMonth(yahrzeit.month).he : '';
  const year = hebrewYear(date) ? hebrewYearLetters(hebrewYear(date)) : '';
  return [day, month, year].filter(Boolean).join(' ');
}

module.exports = { months, findMonth, nextYahrzeit, hebrewYear, formatHebrewDate, hasHebcal: !!HDate };
