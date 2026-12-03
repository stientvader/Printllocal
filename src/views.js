import fs from 'node:fs';
import path from 'node:path';
import { html, raw, number } from './html.js';
import { config } from './config.js';
import { CITIES } from './cities.js';
import { unreadCount } from './services/chat.js';
import { get } from './db.js';

/** Nieuwe, nog niet geaccepteerde opdrachten plus open aanvragen van de laatste twee weken zonder eigen offerte. */
function providerTodoCount(providerId, userId) {
  return get(
    `SELECT (SELECT COUNT(*) FROM orders o WHERE o.provider_id = ? AND o.status = 'paid'
               AND NOT EXISTS (SELECT 1 FROM proposals pr WHERE pr.order_id = o.id AND pr.status = 'open'))
          + (SELECT COUNT(*) FROM requests r WHERE r.status = 'open' AND r.customer_id != ? AND r.created_at >= datetime('now', '-14 days')
               AND NOT EXISTS (SELECT 1 FROM offers f WHERE f.request_id = r.id AND f.provider_id = ?)) AS n`,
    providerId, userId, providerId,
  ).n;
}
import { statusLabel, statusTone } from './services/orders.js';

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  cube: '<path d="m12 2.5 8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M12 12l8.5-4.7M12 12v9.5M12 12 3.5 7.3"/>',
  list: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  chat: '<path d="M4 5h16v11H9.5L4 20z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  truck: '<path d="M2 6h12v10H2zM14 10h4l4 3.5V16h-8z"/><circle cx="6.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  shield: '<path d="m12 3 8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  printer: '<path d="M4 4h16v16H4z"/><path d="M8 4v5h8V4M12 9v4M9 17h6"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  send: '<path d="m4 12 16-8-6 16-3-6z"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  bolt: '<path d="M13 2 5 13.5h6L10 22l9-12h-6z"/>',
};

// Illustraties: de Dreamina-beelden in public/img/dreamina als ze aanwezig zijn, anders de getekende SVG.
const ART = {
  hero: ['hero.jpg', 1000, 931, 'hero.svg', 400, 360],
  aanbieder: ['aanbieder.jpg', 800, 745, 'aanbieder.svg', 320, 260],
  'stap-upload': ['stap-upload.jpg', 320, 320, 'step-upload.svg', 120, 120],
  'stap-kies': ['stap-kies.jpg', 320, 320, 'step-kies.svg', 120, 120],
  'stap-ontvang': ['stap-ontvang.jpg', 320, 320, 'step-ontvang.svg', 120, 120],
};
const photoArt = new Set(Object.keys(ART).filter((key) => fs.existsSync(path.join(config.root, 'public/img/dreamina', ART[key][0]))));

/** <img> voor een illustratie; krijgt de klasse is-photo als het de Dreamina-foto is. */
export function art(key, className) {
  const [jpg, w, h, svg, sw, sh] = ART[key];
  return photoArt.has(key)
    ? html`<img class="${className} is-photo" src="/img/dreamina/${jpg}" alt="" width="${w}" height="${h}" loading="${key === 'hero' ? 'eager' : 'lazy'}" decoding="async"${key === 'hero' ? raw(' fetchpriority="high"') : ''}>`
    : html`<img class="${className}" src="/img/${svg}" alt="" width="${sw}" height="${sh}">`;
}

export const icon = (name) => raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`);

// Beeldmerk: een locatiepin die uit geprinte lagen is opgebouwd.
const LOGO_MARK = raw(
  '<svg class="logo-mark" viewBox="0 0 30 32" aria-hidden="true"><defs><clipPath id="logo-pin"><path d="M15 31C15 31 3 19.6 3 12.2a12 12 0 0 1 24 0C27 19.6 15 31 15 31Z"/></clipPath></defs>' +
    '<g clip-path="url(#logo-pin)"><rect width="30" height="32" fill="#0f3f36"/><rect y="10.4" width="30" height="4.6" fill="#ff9bb8"/><rect y="15.8" width="30" height="4.6" fill="#ffd25e"/><rect y="21.2" width="30" height="4.6" fill="#ff9bb8"/><rect y="26.6" width="30" height="6" fill="#ffd25e"/></g>' +
    '<circle cx="15" cy="12" r="4.2" fill="#fff7ea"/><path d="M15 31C15 31 3 19.6 3 12.2a12 12 0 0 1 24 0C27 19.6 15 31 15 31Z" fill="none" stroke="#0f3f36" stroke-width="2" stroke-linejoin="round"/></svg>',
);
const LOGO = html`${LOGO_MARK}<span>print<span class="logo-ll">ll</span>ocal</span>`;

export function layout(req, { title, body, active = '', scripts = [], immersive = false }) {
  const user = req.user;
  const unread = user ? unreadCount(user.id) : 0;
  const badge = unread ? html`<span class="badge-count">${unread > 9 ? '9+' : unread}</span>` : '';
  // Aanbieders: nieuwe opdrachten en open aanvragen zonder offerte, zodat ze die niet missen.
  const todo = user?.provider_id ? providerTodoCount(user.provider_id, user.id) : 0;
  const todoBadge = todo ? html`<span class="badge-count">${todo > 9 ? '9+' : todo}</span>` : '';
  const tabs = user
    ? [
        ['home', '/', 'Home', 'home'],
        ['print', '/nieuw', 'Printen', 'cube'],
        // Voor een aanbieder is het dashboard met opdrachten het hoofdscherm.
        user.provider_id ? ['orders', '/aanbieder', 'Opdrachten', 'list', todoBadge] : ['orders', '/bestellingen', 'Bestellingen', 'list'],
        ['chat', '/berichten', 'Berichten', 'chat', badge],
        ['account', '/account', 'Account', 'user'],
      ]
    : [
        ['home', '/', 'Home', 'home'],
        ['print', '/nieuw', 'Printen', 'cube'],
        ['providers', '/aanbieders', 'Aanbieders', 'pin'],
        ['account', '/inloggen', 'Inloggen', 'user'],
      ];
  const current = (key) => (key === active ? raw(' aria-current="page"') : '');
  const flash = req.flash;

  return String(html`<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#fff7ea">
<title>${title ? `${title} · ` : ''}${config.siteName}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/bricolage-grotesque.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="${immersive ? 'immersive' : ''}">
${config.demo ? html`<div class="demo-strip">Demo · betalingen zijn gesimuleerd</div>` : ''}
<header class="topbar">
  <a class="logo" href="/" aria-label="${config.siteName}">${LOGO}</a>
  <nav class="topnav" aria-label="Hoofdmenu">
    <a href="/nieuw"${current('print')}>Printen</a>
    <a href="/aanbieders"${current('providers')}>Aanbieders</a>
    ${user
      ? html`<a href="${user.provider_id ? '/aanbieder' : '/bestellingen'}"${current('orders')}>${user.provider_id ? html`Opdrachten ${todoBadge}` : 'Bestellingen'}</a>
             <a href="/berichten"${current('chat')}>Berichten ${badge}</a>
             <a href="/account"${current('account')}>Account</a>`
      : html`<a href="/inloggen"${current('account')}>Inloggen</a>`}
  </nav>
  ${user
    ? html`<a class="topbar-user" href="/account" aria-label="Account">${avatar(user.name, 'sm')}</a>`
    : ''}
</header>
<main class="container">
  ${flash ? html`<div class="notice notice-${flash.tone}" role="status">${flash.message}</div>` : ''}
  ${body}
  ${active === 'home' ? html`<footer class="footer"><span class="logo">${LOGO}</span><span>Laag voor laag, bij jou om de hoek.</span></footer>` : ''}
</main>
<nav class="tabbar" aria-label="Navigatie">
  ${tabs.map(([key, href, label, ic, extra]) => html`<a href="${href}"${current(key)}><span class="tab-icon">${icon(ic)}${extra}</span>${label}</a>`)}
</nav>
<script type="module" src="/js/app.js"></script>
${scripts.map((src) => html`<script type="module" src="${src}"></script>`)}
</body>
</html>`);
}

// ---------------------------------------------------------------- bouwstenen

const AVATAR_TONES = ['pink', 'sun', 'pine', 'mint', 'blush'];

export function avatar(name, size = '') {
  const initials = String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  let sum = 0;
  for (const ch of String(name)) sum += ch.codePointAt(0);
  return html`<span class="avatar ${size ? `avatar-${size}` : ''} tone-${AVATAR_TONES[sum % AVATAR_TONES.length]}" aria-hidden="true">${initials}</span>`;
}

export function rating(value, count) {
  if (!count) return html`<span class="rating rating-new">Nieuw</span>`;
  return html`<span class="rating"><span class="star">★</span> ${number(value)} <span class="muted">(${count})</span></span>`;
}

export const stars = (n) => html`<span class="stars" aria-label="${n} van de 5 sterren">${'★'.repeat(n)}<span class="stars-off">${'★'.repeat(5 - n)}</span></span>`;

export const statusBadge = (order, role = 'customer') => html`<span class="badge badge-${statusTone(order, role)}">${statusLabel(order, role)}</span>`;

export const errorBox = (message) => (message ? html`<div class="notice notice-error" role="alert">${message}</div>` : '');

export function citySelect(name, value, { required = true, placeholder = 'Kies de dichtstbijzijnde plaats' } = {}) {
  return html`<select name="${name}" id="${name}"${required ? raw(' required') : ''}>
    <option value="">${placeholder}</option>
    ${CITIES.map((c) => html`<option${c === value ? raw(' selected') : ''}>${c}</option>`)}
  </select>`;
}

export const checked = (cond) => (cond ? raw(' checked') : '');
export const selected = (cond) => (cond ? raw(' selected') : '');

export function pageHead(title, { back = null, sub = '' } = {}) {
  return html`<div class="page-head">
    ${back ? html`<a class="back" href="${back}" aria-label="Terug">${icon('back')}</a>` : ''}
    <div><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ''}</div>
  </div>`;
}

export function emptyState(text, href, label) {
  return html`<div class="empty"><p>${text}</p>${href ? html`<a class="btn btn-primary" href="${href}">${label}</a>` : ''}</div>`;
}

export function providerCard(p) {
  return html`<a class="card provider-card" href="/aanbieders/${p.id}">
    ${avatar(p.display_name)}
    <div class="provider-card-body">
      <div class="row-between"><strong>${p.display_name}</strong>${rating(p.rating, p.review_count)}</div>
      <div class="meta">${icon('pin')} ${p.city}${p.distanceKm != null ? ` · ${p.distanceKm}\u00a0km` : ''} · ${p.available ? `klaar in ± ${p.lead_time_days} werkdagen` : 'tijdelijk niet beschikbaar'}</div>
      ${p.completed_count ? html`<div class="meta">${p.completed_count} ${p.completed_count === 1 ? 'opdracht' : 'opdrachten'} afgerond</div>` : ''}
    </div>
  </a>`;
}
