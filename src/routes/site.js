import { Router } from 'express';
import { run } from '../db.js';
import { config } from '../config.js';
import { html, money, dateShort, monthYear } from '../html.js';
import { layout, icon, avatar, rating, stars, providerCard, pageHead, citySelect, errorBox, emptyState } from '../views.js';
import { requireUser } from '../services/auth.js';
import { flash } from '../flash.js';
import { isCity, distanceKm } from '../cities.js';
import { listProviders, getProvider, printersOf, materialsOf, reviewsOf } from '../services/providers.js';
import { splitColors } from '../services/quotes.js';
import { MATERIALS, TECH_LABELS } from '../../shared/estimate.js';

export const router = Router();

router.get('/', (req, res) => {
  const top = listProviders({ limit: 3 });
  const body = html`
    <section class="hero">
      <h1>Laat het printen bij de <em>buren</em></h1>
      <p class="lead">Upload je 3D-model en zie direct wat het kost.</p>
      <a class="btn btn-accent btn-large btn-block" href="/nieuw">${icon('upload')} Upload je model</a>
      <a class="hero-link" href="/aanvraag">Geen 3D-bestand? Beschrijf wat je nodig hebt</a>
      <img class="hero-art" src="/img/hero.svg" alt="" width="400" height="360">
    </section>

    <section>
      <h2>Zo werkt het</h2>
      <ol class="steps">
        <li><img class="step-art" src="/img/step-upload.svg" alt="" width="72" height="72"><div><strong>1. Upload of beschrijf</strong><p>Met een bestand zie je meteen een prijs.</p></div></li>
        <li><img class="step-art" src="/img/step-kies.svg" alt="" width="72" height="72"><div><strong>2. Kies</strong><p>Een printer bij jou in de buurt.</p></div></li>
        <li><img class="step-art" src="/img/step-ontvang.svg" alt="" width="72" height="72"><div><strong>3. Ontvang</strong><p>Pas daarna krijgt de aanbieder je geld.</p></div></li>
      </ol>
    </section>

    ${top.length
      ? html`<section>
          <div class="row-between"><h2>Aanbieders</h2><a class="link" href="/aanbieders">Bekijk alle</a></div>
          <div class="stack">${top.map(providerCard)}</div>
        </section>`
      : ''}

    <section class="card cta-card">
      <h2>Staat jouw printer vaak stil?</h2>
      <p>Print voor de buurt, tegen je eigen tarief.</p>
      <a class="btn btn-primary" href="/aanbieder">Word aanbieder</a>
      <img class="cta-art" src="/img/aanbieder.svg" alt="" width="320" height="260">
    </section>`;
  res.send(layout(req, { title: '', body, active: 'home' }));
});

router.get('/aanbieders', (req, res) => {
  const city = isCity(String(req.query.plaats)) ? String(req.query.plaats) : req.user?.city || '';
  const providers = listProviders().map((p) => ({ ...p, distanceKm: city ? distanceKm(city, p.city) : null }));
  if (city) providers.sort((a, b) => b.available - a.available || a.distanceKm - b.distanceKm);
  const body = html`
    ${pageHead('Aanbieders')}
    <form method="get" action="/aanbieders">
      <label>Jouw plaats${citySelect('plaats', city, { required: false, placeholder: 'Kies een plaats voor afstanden' })}</label>
      <noscript><button class="btn btn-small">Toon</button></noscript>
    </form>
    ${providers.length ? html`<div class="stack">${providers.map(providerCard)}</div>` : emptyState('Nog geen aanbieders.', '/aanbieder', 'Word de eerste')}`;
  res.send(layout(req, { title: 'Aanbieders', body, active: 'providers' }));
});

router.get('/aanbieders/:id', (req, res, next) => {
  const p = getProvider(Number(req.params.id));
  if (!p) return next();
  const printers = printersOf(p.id);
  const materials = materialsOf(p.id);
  const reviews = reviewsOf(p.id);
  const own = req.user?.id === p.user_id;

  const body = html`
    ${pageHead(p.display_name, { back: '/aanbieders' })}
    <section class="card profile-head">
      ${avatar(p.display_name, 'lg')}
      <div>
        <div class="meta">${icon('pin')} ${p.city}</div>
        <div class="profile-stats">
          ${rating(p.rating, p.review_count)}
          <span class="muted">${p.completed_count} ${p.completed_count === 1 ? 'opdracht' : 'opdrachten'} afgerond</span>
        </div>
        <span class="badge badge-${p.available ? 'ok' : 'muted'}">${p.available ? `Klaar in ± ${p.lead_time_days} werkdagen` : 'Tijdelijk niet beschikbaar'}</span>
        <div class="meta">${[p.offers_pickup ? 'Ophalen' : '', p.offers_shipping ? `verzenden ${money(p.shipping_fee_cents)}` : ''].filter(Boolean).join(' of ').replace(/^v/, 'V')}</div>
        ${p.availability_note ? html`<p class="muted small">${p.availability_note}</p>` : ''}
      </div>
    </section>

    ${p.bio ? html`<section><p class="prose">${p.bio}</p></section>` : ''}

    <div class="actions">
      <a class="btn btn-accent" href="/nieuw">Laat hier printen</a>
      ${own
        ? html`<a class="btn" href="/aanbieder/profiel">Profiel bewerken</a>`
        : req.user
          ? html`<form method="post" action="/berichten/start"><input type="hidden" name="aanbieder" value="${p.id}"><button class="btn btn-block">${icon('chat')} Stuur bericht</button></form>`
          : html`<a class="btn" href="/inloggen?next=${encodeURIComponent(`/aanbieders/${p.id}`)}">${icon('chat')} Stuur bericht</a>`}
    </div>

    <section>
      <h2>Beoordelingen</h2>
      ${reviews.length
        ? html`<div class="stack">${reviews.map((r) => html`<article class="card review">
            <div class="row-between">${stars(r.rating)}<span class="muted small">${r.customer_name.split(' ')[0]} · ${dateShort(r.created_at)}</span></div>
            ${r.comment ? html`<p>${r.comment}</p>` : ''}
          </article>`)}</div>`
        : html`<p class="muted">Nog geen beoordelingen.</p>`}
    </section>

    <details class="advanced">
      <summary>Printers, materialen en tarieven</summary>
      <div class="stack">
        ${printers.length
          ? html`<ul class="list">${printers.map((pr) => html`<li><div><strong>${pr.name}</strong><div class="meta">${TECH_LABELS[pr.technology]}</div></div><span class="muted">${pr.build_x} × ${pr.build_y} × ${pr.build_z} mm</span></li>`)}</ul>`
          : html`<p class="muted">Nog geen printers toegevoegd.</p>`}
        ${materials.length
          ? html`<ul class="list">${materials.map((m) => html`<li><div><strong>${MATERIALS[m.material]?.label ?? m.material}</strong><div class="meta">${splitColors(m.colors).join(', ') || 'Kleur in overleg'}</div></div><span class="muted">${money(m.price_per_kg_cents)} / kg</span></li>`)}</ul>`
          : html`<p class="muted">Nog geen materialen toegevoegd.</p>`}
        <p class="meta">${money(p.hourly_rate_cents)} per printuur · ${money(p.startup_fee_cents)} starttarief</p>
      </div>
    </details>`;
  res.send(layout(req, { title: p.display_name, body, active: 'providers' }));
});

// ---------------------------------------------------------------- account

function accountPage(req, res, error = '') {
  const u = req.user;
  const body = html`
    ${pageHead('Account')}
    <ul class="list card nav-list">
      ${u.provider_id ? html`<li><a href="/bestellingen?rol=klant">${icon('list')} Mijn bestellingen</a></li>` : ''}
      <li><a href="/aanbieder${u.provider_id ? '/profiel' : ''}">${icon('printer')} ${u.provider_id ? 'Mijn aanbod' : 'Word aanbieder'}</a></li>
      ${u.provider_id ? html`<li><a href="/aanbieders/${u.provider_id}">${icon('user')} Mijn openbare profiel</a></li>` : ''}
    </ul>

    <section>
      ${errorBox(error)}
      <form method="post" action="/account" class="form card">
        <p class="meta">${u.email}</p>
        <label>Naam<input name="naam" value="${u.name}" required maxlength="60" autocomplete="name"></label>
        <label>Plaats${citySelect('plaats', u.city, { required: false, placeholder: 'Geen plaats gekozen' })}
          <span class="hint">Voor de afstand tot aanbieders.</span></label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
    </section>

    <form method="post" action="/uitloggen"><button class="btn btn-block">Uitloggen</button></form>
`;
  res.send(layout(req, { title: 'Account', body, active: 'account' }));
}

router.get('/account', requireUser, (req, res) => accountPage(req, res));

router.post('/account', requireUser, (req, res) => {
  const name = String(req.body.naam || '').trim();
  const city = String(req.body.plaats || '');
  if (name.length < 2 || name.length > 60) return accountPage(req, res.status(400), 'Vul je naam in.');
  if (city && !isCity(city)) return accountPage(req, res.status(400), 'Kies een plaats uit de lijst.');
  run('UPDATE users SET name = ?, city = ? WHERE id = ?', name, city, req.user.id);
  flash(res, 'Je gegevens zijn opgeslagen.');
  res.redirect(303, '/account');
});
