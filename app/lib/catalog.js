'use strict';

const fs = require('fs');
const path = require('path');

const INDEX_FILE = path.join(__dirname, '..', 'catalog', 'mishna-index.json');
const ORDERS_FILE = path.join(__dirname, '..', 'catalog', 'orders.json');
let cache = null;

function catalog() {
  if (cache) return cache;
  if (fs.existsSync(INDEX_FILE)) cache = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  else {
    const orders = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8')).map(o => ({
      n: o.n, he: o.he,
      tractates: o.tractates.map(([he, title]) => ({
        id: title.replace(/^Mishnah\s+/, '').replace(/\s+/g, '_'), he, sefaria: title,
        chapters: [], count: 0
      }))
    }));
    cache = { total: 0, source: 'Sefaria', orders };
  }
  return cache;
}

function tractates() {
  const out = [];
  for (const o of catalog().orders)
    for (const t of o.tractates) out.push({ ...t, orderN: o.n, orderHe: o.he });
  return out;
}

function getTractate(id) { return tractates().find(t => t.id === id) || null; }

function parseRef(ref) {
  const m = String(ref || '').match(/^([A-Za-z_]+):(\d+):(\d+)$/);
  if (!m) return null;
  return { id: m[1], chapter: Number(m[2]), mishna: Number(m[3]) };
}

function isValidRef(ref) {
  const p = parseRef(ref);
  if (!p) return false;
  const t = getTractate(p.id);
  return !!(t && t.chapters[p.chapter - 1] && p.mishna >= 1 && p.mishna <= t.chapters[p.chapter - 1].count);
}

function hebrewNum(n) {
  n = Number(n);
  const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  const hundreds = ['', 'ק', 'ר', 'ש', 'ת'];
  if (n === 15) return 'טו';
  if (n === 16) return 'טז';
  let out = '';
  if (n >= 400) { out += hundreds[4]; n -= 400; }
  else if (n >= 300) { out += hundreds[3]; n -= 300; }
  else if (n >= 200) { out += hundreds[2]; n -= 200; }
  else if (n >= 100) { out += hundreds[1]; n -= 100; }
  if (n >= 90) { out += tens[9]; n -= 90; }
  else if (n >= 80) { out += tens[8]; n -= 80; }
  else if (n >= 70) { out += tens[7]; n -= 70; }
  else if (n >= 60) { out += tens[6]; n -= 60; }
  else if (n >= 50) { out += tens[5]; n -= 50; }
  else if (n >= 40) { out += tens[4]; n -= 40; }
  else if (n >= 30) { out += tens[3]; n -= 30; }
  else if (n >= 20) { out += tens[2]; n -= 20; }
  else if (n >= 10) { out += tens[1]; n -= 10; }
  if (n > 0) out += ones[n];
  return out;
}

function label(ref) {
  const p = parseRef(ref);
  if (!p) return String(ref || '');
  const t = getTractate(p.id);
  return `${t ? t.he : p.id} ${hebrewNum(p.chapter)}:${hebrewNum(p.mishna)}`;
}

function sefariaRef(ref) {
  const p = parseRef(ref);
  if (!p) return null;
  const t = getTractate(p.id);
  return t ? `${t.sefaria} ${p.chapter}:${p.mishna}` : null;
}

function offset(ref) {
  const p = parseRef(ref);
  if (!p) return -1;
  let sum = 0;
  for (const t of tractates()) {
    if (t.id === p.id) {
      for (let i = 0; i < p.chapter - 1; i++) sum += t.chapters[i].count;
      return sum + p.mishna - 1;
    }
    sum += t.count;
  }
  return -1;
}

function fromOffset(target) {
  let sum = 0;
  for (const t of tractates()) {
    if (target < sum + t.count) {
      let rest = target - sum;
      for (let i = 0; i < t.chapters.length; i++) {
        if (rest < t.chapters[i].count) return `${t.id}:${i + 1}:${rest + 1}`;
        rest -= t.chapters[i].count;
      }
    }
    sum += t.count;
  }
  return null;
}

function nextRef(ref) { const i = offset(ref); return i < 0 ? null : fromOffset(i + 1); }
function prevRef(ref) { const i = offset(ref); return i <= 0 ? null : fromOffset(i - 1); }

module.exports = {
  catalog, tractates, getTractate, parseRef, isValidRef, hebrewNum,
  label, sefariaRef, offset, fromOffset, nextRef, prevRef
};
