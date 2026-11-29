'use strict';

const crypto = require('crypto');
const { readJson, writeJson } = require('./store');

const COOKIE = 'mishna_session';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60;
const ITERATIONS = 120000;

function normalizePhone(p) { return String(p || '').replace(/\D/g, ''); }

function hashPassword(password, salt, algo) {
  return crypto.pbkdf2Sync(password, Buffer.from(salt, 'base64'), ITERATIONS, 32, algo).toString('base64');
}

function passwordMatches(user, password) {
  const expected = Buffer.from(user.hash || '', 'base64');
  const algos = [...new Set([user.algo || 'sha256', 'sha1', 'sha256'])];
  for (const algo of algos) {
    const actual = Buffer.from(hashPassword(password, user.salt, algo), 'base64');
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) return true;
  }
  return false;
}

function findUser(phone) { return readJson('users', []).find(u => u.phone === phone); }

function getToken(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

function currentPhone(req) {
  const token = getToken(req);
  if (!token) return null;
  const session = readJson('sessions', []).find(s => s.token === token && s.expires > Date.now());
  return session ? session.phone : null;
}

function requirePhone(req) {
  const phone = currentPhone(req);
  if (!phone) throw Object.assign(new Error('לא מחובר'), { status: 401 });
  return phone;
}

function setSession(res, phone) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessions = readJson('sessions', []).filter(s => s.expires > Date.now());
  sessions.push({ token, phone, expires: Date.now() + SESSION_MAX_AGE * 1000 });
  writeJson('sessions', sessions);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; SameSite=Lax${process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`);
}

function clearSession(req, res) {
  const token = getToken(req);
  if (token) writeJson('sessions', readJson('sessions', []).filter(s => s.token !== token));
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
}

module.exports = {
  COOKIE, normalizePhone, hashPassword, passwordMatches, findUser,
  currentPhone, requirePhone, setSession, clearSession
};
