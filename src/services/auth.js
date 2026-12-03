import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { get, run } from '../db.js';

const scryptAsync = promisify(scrypt);
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, saltHex, keyHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = await scryptAsync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(keyHex, 'hex');
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq !== -1 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/' };

/** In de database staat alleen een hash van het sessietoken. */
export function startSession(res, userId) {
  const token = randomBytes(32).toString('base64url');
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha(token), userId, Date.now() + SESSION_MS);
  res.cookie('sid', token, { ...cookieOptions, maxAge: SESSION_MS });
}

export function endSession(req, res) {
  const token = readCookie(req, 'sid');
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
  res.clearCookie('sid', cookieOptions);
}

export function loadUser(req, res, next) {
  const token = readCookie(req, 'sid');
  const user = token
    ? get(
        `SELECT u.id, u.name, u.email, u.city, u.is_admin, p.id AS provider_id
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           LEFT JOIN providers p ON p.user_id = u.id
          WHERE s.token_hash = ? AND s.expires_at > ?`,
        sha(token),
        Date.now(),
      ) || null
    : null;
  // Beheerders: in de database aangevinkt, of via ADMIN_EMAILS in de omgeving.
  if (user) user.is_admin = user.is_admin || config.adminEmails.includes(user.email.toLowerCase()) ? 1 : 0;
  req.user = user;
  next();
}

export function requireUser(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') return res.redirect(`/inloggen?next=${encodeURIComponent(req.originalUrl)}`);
  res.status(401).send('Log eerst in.');
}

/** Alleen interne paden, zodat ?next= geen open redirect wordt. */
export function safeNext(value) {
  const next = String(value || '');
  return /^\/(?![/\\])/.test(next) ? next : '/';
}

/**
 * CSRF-bescherming zonder tokens: de sessiecookie is SameSite=Lax én we weigeren
 * elke schrijfactie waarvan de browser zegt dat hij van een andere site komt.
 */
export function sameOriginOnly(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try {
      host = new URL(origin).host;
    } catch {}
    if (host !== req.host) return res.status(403).send('Verzoek geweigerd.');
  } else {
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none') return res.status(403).send('Verzoek geweigerd.');
  }
  next();
}

// Eenvoudige teller in het geheugen; genoeg voor één serverproces.
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  return ++bucket.count <= max;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (bucket.reset < now) buckets.delete(key);
}, 60_000).unref();

export function requireAdmin(req, res, next) {
  if (req.user?.is_admin) return next();
  if (!req.user) return requireUser(req, res, next);
  res.status(404).send('Niet gevonden.');
}
