import { Router } from 'express';
import { get, run } from '../db.js';
import { config } from '../config.js';
import { html } from '../html.js';
import { layout, errorBox } from '../views.js';
import { hashPassword, verifyPassword, startSession, endSession, safeNext, rateLimit } from '../services/auth.js';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../seed.js';

export const router = Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loginPage(req, res, { error = '', email = '' } = {}) {
  const next = safeNext(req.query.next ?? req.body?.next);
  const body = html`
    <div class="auth">
      <h1>Inloggen</h1>
      ${errorBox(error)}
      <form method="post" action="/inloggen" class="form card">
        <input type="hidden" name="next" value="${next}">
        <label>E-mailadres<input type="email" name="email" value="${email}" required autocomplete="email" inputmode="email"></label>
        <label>Wachtwoord<input type="password" name="wachtwoord" required autocomplete="current-password"></label>
        <button class="btn btn-primary btn-large">Inloggen</button>
      </form>
      <p class="center">Nog geen account? <a class="link" href="/registreren?next=${encodeURIComponent(next)}">Maak er een aan</a></p>
      ${config.demo
        ? html`<div class="card demo-logins">
            <strong>Demo-accounts</strong>
            <p class="muted small">Wachtwoord voor beide: <code>${DEMO_PASSWORD}</code></p>
            ${DEMO_ACCOUNTS.map((a) => html`<form method="post" action="/inloggen">
              <input type="hidden" name="next" value="${next}">
              <input type="hidden" name="email" value="${a.email}">
              <input type="hidden" name="wachtwoord" value="${DEMO_PASSWORD}">
              <button class="btn btn-block">Inloggen als ${a.label}</button>
            </form>`)}
          </div>`
        : ''}
    </div>`;
  res.send(layout(req, { title: 'Inloggen', body, active: 'account' }));
}

router.get('/inloggen', (req, res) => {
  if (req.user) return res.redirect(safeNext(req.query.next));
  loginPage(req, res);
});

router.post('/inloggen', async (req, res) => {
  const email = String(req.body.email || '').trim();
  const password = String(req.body.wachtwoord || '');
  if (!rateLimit(`login:${req.ip}`, 20, 15 * 60_000) || !rateLimit(`login:${email.toLowerCase()}`, 10, 15 * 60_000)) {
    return loginPage(req, res.status(429), { error: 'Te veel pogingen. Probeer het over een kwartier opnieuw.', email });
  }
  const user = get('SELECT id, password_hash FROM users WHERE email = ?', email);
  // Ook bij een onbekend adres een hash berekenen, zodat de responstijd niets verraadt.
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) return loginPage(req, res.status(401), { error: 'Onjuist e-mailadres of wachtwoord.', email });
  startSession(res, user.id);
  res.redirect(303, safeNext(req.body.next));
});

const DUMMY_HASH = await hashPassword('niet-in-gebruik');

function registerPage(req, res, { error = '', values = {} } = {}) {
  const next = safeNext(req.query.next ?? req.body?.next);
  const body = html`
    <div class="auth">
      <h1>Account aanmaken</h1>
      <p class="muted">Eén account om te bestellen én om zelf te printen voor anderen.</p>
      ${errorBox(error)}
      <form method="post" action="/registreren" class="form card">
        <input type="hidden" name="next" value="${next}">
        <label>Naam<input name="naam" value="${values.name ?? ''}" required maxlength="60" autocomplete="name"></label>
        <label>E-mailadres<input type="email" name="email" value="${values.email ?? ''}" required maxlength="120" autocomplete="email" inputmode="email"></label>
        <label>Wachtwoord<input type="password" name="wachtwoord" required minlength="8" maxlength="200" autocomplete="new-password">
          <span class="hint">Minimaal 8 tekens.</span></label>
        <button class="btn btn-primary btn-large">Account aanmaken</button>
      </form>
      <p class="center">Al een account? <a class="link" href="/inloggen?next=${encodeURIComponent(next)}">Log in</a></p>
    </div>`;
  res.send(layout(req, { title: 'Account aanmaken', body, active: 'account' }));
}

router.get('/registreren', (req, res) => {
  if (req.user) return res.redirect(safeNext(req.query.next));
  registerPage(req, res);
});

router.post('/registreren', async (req, res) => {
  const name = String(req.body.naam || '').trim();
  const email = String(req.body.email || '').trim();
  const password = String(req.body.wachtwoord || '');
  const values = { name, email };
  const fail = (error, status = 400) => registerPage(req, res.status(status), { error, values });

  if (!rateLimit(`register:${req.ip}`, 10, 60 * 60_000)) return fail('Te veel aanmeldingen vanaf dit adres. Probeer het later opnieuw.', 429);
  if (name.length < 2 || name.length > 60) return fail('Vul je naam in.');
  if (!EMAIL.test(email) || email.length > 120) return fail('Vul een geldig e-mailadres in.');
  if (password.length < 8 || password.length > 200) return fail('Kies een wachtwoord van minimaal 8 tekens.');
  if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail('Er bestaat al een account met dit e-mailadres.');

  const id = run('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)', email, name, await hashPassword(password)).lastInsertRowid;
  startSession(res, id);
  res.redirect(303, safeNext(req.body.next));
});

router.post('/uitloggen', (req, res) => {
  endSession(req, res);
  res.redirect(303, '/');
});
