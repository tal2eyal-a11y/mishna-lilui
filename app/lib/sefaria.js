'use strict';

const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./store');
const catalog = require('./catalog');

const CACHE_DIR = path.join(DATA_DIR, 'text-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

function cacheFile(ref) {
  return path.join(CACHE_DIR, ref.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
}

function fromCache(ref) {
  try {
    const data = JSON.parse(fs.readFileSync(cacheFile(ref), 'utf8'));
    return { ...data, cached: true };
  } catch (_) { return null; }
}

async function getText(ref) {
  if (!catalog.isValidRef(ref)) throw Object.assign(new Error('משנה לא תקינה'), { status: 400 });
  const sefariaRef = catalog.sefariaRef(ref);
  const cached = fromCache(ref);
  if (cached) return { ...cached, ref };

  const url = 'https://www.sefaria.org/api/texts/' + encodeURIComponent(sefariaRef) + '?context=0';
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Sefaria HTTP ' + res.status);
  const data = await res.json();
  const result = {
    ref,
    heRef: data.heRef || catalog.label(ref),
    he: String(data.he || ''),
    sefariaUrl: 'https://www.sefaria.org/' + encodeURIComponent(sefariaRef),
    source: 'Sefaria',
    fetchedAt: new Date().toISOString()
  };
  try { fs.writeFileSync(cacheFile(ref), JSON.stringify(result), 'utf8'); } catch (_) { /* מטמון הוא optimizations */ }
  return { ...result, cached: false };
}

module.exports = { getText };
