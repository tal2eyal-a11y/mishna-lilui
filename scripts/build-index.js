#!/usr/bin/env node
'use strict';

// בונה אינדקס קבוע של כל המשניות מתוך orders.json + Sefaria.
// רץ פעם אחת (או כשהתוכן משתנה): npm run build:index

const fs = require('fs');
const path = require('path');
const ordersSource = require('../app/catalog/orders.json');

const OUT = path.join(__dirname, '..', 'app', 'catalog', 'mishna-index.json');
const BASE = 'https://www.sefaria.org/api';
const DELAY_MS = 750;

const ALTERNATIVES = {
  'Mishnah Parah': ['Mishnah Parah', 'Mishnah Para'],
  'Mishnah Oktzin': ['Mishnah Oktzin', 'Mishnah Uktzin'],
  'Mishnah Mikvaot': ['Mishnah Mikvaot', 'Mishnah Mikveh'],
  'Mishnah Tevul Yom': ['Mishnah Tevul Yom', 'Mishnah Tebul Yom'],
  'Mishnah Eduyot': ['Mishnah Eduyot', 'Mishnah Eduodot'],
  'Mishnah Terumot': ['Mishnah Terumot', 'Mishnah Trumot'],
  'Mishnah Maasrot': ['Mishnah Maasrot', 'Mishnah Maaserot'],
  'Mishnah Maaser Sheni': ['Mishnah Maaser Sheni', 'Mishnah Maasor Sheni']
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      if (attempt === 4) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

function slug(title) {
  return title.replace(/^Mishnah\s+/, '').replace(/\s+/g, '_');
}

function chapterCounts(index, text) {
  const nested = Array.isArray(text) && Array.isArray(text[0]) ? text
    : Array.isArray(index.he) && Array.isArray(index.he[0]) ? index.he : null;
  if (nested) return nested.map(ch => ch.length);

  const lengths = (index.schema && index.schema.lengths) || index.lengths || [];
  const chapters = Number(lengths[0]) || 0;
  const total = Number(lengths[1]) || 0;
  if (chapters && total) {
    const base = Math.floor(total / chapters);
    const out = Array(chapters).fill(base);
    for (let i = 0; i < total - base * chapters; i++) out[i]++;
    return out;
  }
  return [];
}

async function main() {
  // כברירת מחדל משתמשים באינדקס הקיים ומשלימים רק מסכתות חסרות.
  // npm run build:index -- --force  → בנייה מלאה מחדש מ־Sefaria.
  const force = process.argv.includes('--force');
  const existing = !force && fs.existsSync(OUT)
    ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  const existingById = new Map();
  if (existing) for (const o of existing.orders)
    for (const t of o.tractates) existingById.set(t.id, t);

  const orders = [];
  const problems = [];
  for (const order of ordersSource) {
    const tractates = [];
    for (const [he, title] of order.tractates) {
      const id = slug(title);
      if (existingById.has(id)) {
        const reused = existingById.get(id);
        tractates.push(reused);
        process.stdout.write(`${he}: ${reused.chapters.length} פרקים, ${reused.count} משניות (מהאינדקס הקיים)\n`);
        continue;
      }
      let found = null;
      for (const candidate of ALTERNATIVES[title] || [title]) {
        try {
          const index = await getJson(`${BASE}/index/${encodeURIComponent(candidate)}`);
          if (index && index.title && index.schema) { found = { title: candidate, index }; break; }
        } catch (_) { /* נסה חלופה */ }
        await sleep(DELAY_MS);
      }
      if (!found) { problems.push(`${he}: אין אינדקס ב־Sefaria (${title})`); continue; }

      let text = null;
      try { text = await getJson(`${BASE}/texts/${encodeURIComponent(found.index.title)}?context=0`); }
      catch (_) { /* נסתפק באינדקס */ }

      const chapters = chapterCounts(found.index, text && (text.he || text.text));
      if (!chapters.length) problems.push(`${he}: לא נמצאו פרקים`);

      tractates.push({
        id,
        he: he,
        sefaria: found.index.title,
        chapters: chapters.map((count, i) => ({ n: i + 1, count })),
        count: chapters.reduce((a, b) => a + b, 0)
      });
      process.stdout.write(`${he}: ${chapters.length} פרקים, ${tractates[tractates.length - 1].count} משניות\n`);
      await sleep(DELAY_MS);
    }
    orders.push({ n: order.n, he: order.he, tractates });
  }

  const total = orders.reduce((sum, o) => sum + o.tractates.reduce((s, t) => s + t.count, 0), 0);
  const catalog = { total, source: 'Sefaria (public domain / CC)', built: new Date().toISOString(), orders };
  fs.writeFileSync(OUT, JSON.stringify(catalog, null, 2), 'utf8');

  console.log('\nסה\"כ משניות באינדקס:', total, '(המספר המסורתי: 4192)');
  console.log('נכתב ל־' + OUT);
  if (problems.length) console.log('שימו לב:\n' + problems.join('\n'));
  if (orders.reduce((s, o) => s + o.tractates.length, 0) !== 63) {
    console.error('שגיאה: מספר המסכתות אינו 63');
    process.exitCode = 1;
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
