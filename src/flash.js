import { readCookie } from './services/auth.js';

// Eenmalige melding na een redirect ("Opgeslagen"), via een kortlevende cookie.

const options = { httpOnly: true, sameSite: 'lax', path: '/' };

export function flash(res, message, tone = 'ok') {
  res.cookie('flash', JSON.stringify({ message, tone }), { ...options, maxAge: 60_000 });
}

export function loadFlash(req, res, next) {
  const value = readCookie(req, 'flash');
  req.flash = null;
  if (value) {
    try {
      const { message, tone } = JSON.parse(value);
      if (typeof message === 'string') req.flash = { message, tone: tone === 'error' ? 'error' : 'ok' };
    } catch {}
    res.clearCookie('flash', options);
  }
  next();
}
