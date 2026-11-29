'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

function file(name) { return path.join(DATA_DIR, String(name).replace(/[^a-z0-9_-]/gi, '') + '.json'); }

function readJson(name, fallback) {
  try {
    const raw = fs.readFileSync(file(name), 'utf8');
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch (_) { return fallback; }
}

function writeJson(name, value) {
  const target = file(name);
  const tmp = target + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, target);
}

module.exports = { DATA_DIR, file, readJson, writeJson };
