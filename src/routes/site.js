import { Router } from 'express';
import { run } from '../db.js';
import { config } from '../config.js';
import { html, money, dateShort, monthYear } from '../html.js';
import { layout, icon, avatar, rating, stars, providerCard, pageHead, citySelect, errorBox, emptyState } from '../views.js';
import { requireUser } from '../services/auth.js';
import { flash } from '../flash.js';
import { isCity } from '../cities.js';
import { listProviders, getProvider, printersOf, materialsOf, reviewsOf } from '../services/providers.js';
import { splitColors } from '../services/quotes.js';
import { MATERIALS, TECH_LABELS } from '../../shared/estimate.js';

export const router = Router();

router.get('/', (req, res) => {
  const top = listProviders({ limit: 3 });
  const body = html`
    <section class="hero">
      <p class="eyebrow">3D-printen in de buurt</p>
      <h1>Laat het printen bij de <em>buren</em></h1>
      <p class="lead">Upload je 3D-model, zie direct wat het kost en kies zelf wie het print.</p>
      <a class="btn btn-accent btn-large btn-block" href="/nieuw">${icon('upload')} Upload je model</a>
      <ul class="trust">
        <li>${icon('bolt')} Direct een prijs</li>
        <li>${icon('shield')} Veilig betalen</li>
        <li>${icon('pin')} Ophalen of verzenden</li>
      </ul>
      <img class="hero-art" src="/img/hero.svg" alt="" width="400" height="360">
    </section>

    <section>
      <h2>Zo werkt het</h2>
      <ol class="steps">
        <li><img class="step-art" src="/img/step-upload.svg" alt="" width="72" height="72"><div><strong>1. Upload</strong><p>We meten je model en tonen meteen een prijs.</p></div></li>
        <li><img class="step-art" src="/img/step-kies.svg" alt="" width="72" height="72"><div><strong>2. Kies</strong><p>Vergelijk op prijs, afstand, levertijd en beoordelingen.</p></div></li>
        <li><img class="step-art" src="/img/step-ontvang.svg" alt="" width="72" height="72"><div><strong>3. Ontvang</strong><p>Je betaling staat vast tot je de print in handen hebt.</p></div></li>
      </ol>
    </section>

    ${top.length
      ? html`<section>
          <div class="row-between"><h2>Printers bij jou in de buurt</h2><a class="link" href="/aanbieders">Bekijk alle</a></div>
          <div class="stack">${top.map(providerCard)}</div>
        </section>`
      : ''}

    <section class="card cta-card">
      <h2>Staat jouw printer vaak stil?</h2>
      <p>Maak een profiel, stel je eigen tarieven in en print voor de buurt.</p>
      <a class="btn btn-primary" href="/aanbieder">Word aanbieder</a>
      <img class="cta-art" src="/img/aanbieder.svg" alt="" width="320" height="260">
    </section>`;
  res.send(layout(req, { title: '', body, active: 'home' }));
});

router.get('/aanbieders', (req, res) => {
  const material = Object.hasOwn(MATERIALS, String(req.query.materiaal)) ? String(req.query.materiaal) : '';
  const providers = listProviders({ material });
  const body = html`
    ${pageHead('Aanbieders', { sub: 'Particulieren met een 3D-printer die opdrachten aannemen.' })}
    <div class="chips chips-scroll">
      <a class="chip chip-link${material ? '' : ' is-active'}" href="/aanbieders">Alles</a>
      ${Object.entries(MATERIALS).map(([key, m]) => html`<a class="chip chip-link${material === key ? ' is-active' : ''}" href="/aanbieders?materiaal=${key}">${m.label}</a>`)}
    </div>
    ${providers.length
      ? html`<div class="stack grid-2">${providers.map(providerCard)}</div>`
      : emptyState('Nog geen aanbieders voor dit materiaal.', '/aanbieders', 'Toon alle aanbieders')}`;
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
        <div class="meta">${icon('pin')} ${p.city} · lid sinds ${monthYear(p.created_at)}</div>
        <div class="profile-stats">
          ${rating(p.rating, p.review_count)}
          <span>${p.completed_count} ${p.completed_count === 1 ? 'opdracht' : 'opdrachten'} afgerond</span>
        </div>
        <span class="badge badge-${p.available ? 'ok' : 'muted'}">${p.available ? `Beschikbaar · ± ${p.lead_time_days} werkdagen` : 'Tijdelijk niet beschikbaar'}</span>
        ${p.availability_note ? html`<p class="muted small">${p.availability_note}</p>` : ''}
      </div>
    </section>

    ${p.bio ? html`<section><p class="prose">${p.bio}</p></section>` : ''}

    <div class="actions">
      <a class="btn btn-accent" href="/nieuw">${icon('upload')} Upload model</a>
      ${own
        ? html`<a class="btn" href="/aanbieder/profiel">Profiel bewerken</a>`
        : req.user
          ? html`<form method="post" action="/berichten/start"><input type="hidden" name="aanbieder" value="${p.id}"><button class="btn btn-block">${icon('chat')} Stuur bericht</button></form>`
          : html`<a class="btn" href="/inloggen?next=${encodeURIComponent(`/aanbieders/${p.id}`)}">${icon('chat')} Stuur bericht</a>`}
    </div>

    <section>
      <h2>Printers</h2>
      ${printers.length
        ? html`<ul class="list card">${printers.map((pr) => html`<li><div><strong>${pr.name}</strong><div class="meta">${TECH_LABELS[pr.technology]}</div></div><span class="muted">${pr.build_x} × ${pr.build_y} × ${pr.build_z} mm</span></li>`)}</ul>`
        : html`<p class="muted">Nog geen printers toegevoegd.</p>`}
    </section>

    <section>
      <h2>Materialen en tarieven</h2>
      ${materials.length
        ? html`<ul class="list card">${materials.map((m) => html`<li><div><strong>${MATERIALS[m.material]?.label ?? m.material}</strong><div class="meta">${splitColors(m.colors).join(', ') || 'Kleur in overleg'}</div></div><span class="muted">${money(m.price_per_kg_cents)} / kg</span></li>`)}</ul>`
        : html`<p class="muted">Nog geen materialen toegevoegd.</p>`}
      <ul class="facts">
        <li>${icon('clock')} ${money(p.hourly_rate_cents)} per printuur · ${money(p.startup_fee_cents)} starttarief</li>
        <li>${icon('truck')} ${[p.offers_pickup ? `Ophalen in ${p.city}` : '', p.offers_shipping ? `Verzenden ${money(p.shipping_fee_cents)}` : ''].filter(Boolean).join(' · ')}</li>
      </ul>
    </section>

    <section>
      <h2>Beoordelingen</h2>
      ${reviews.length
        ? html`<div class="stack">${reviews.map((r) => html`<article class="card review">
            <div class="row-between">${stars(r.rating)}<span class="muted small">${dateShort(r.created_at)}</span></div>
            ${r.comment ? html`<p>${r.comment}</p>` : ''}
            <div class="meta">${r.customer_name.split(' ')[0]}</div>
          </article>`)}</div>`
        : html`<p class="muted">Nog geen beoordelingen.</p>`}
    </section>`;
  res.send(layout(req, { title: p.display_name, body, active: 'providers' }));
});

// ---------------------------------------------------------------- account

function accountPage(req, res, error = '') {
  const u = req.user;
  const body = html`
    ${pageHead('Account')}
    <section class="card profile-head">
      ${avatar(u.name, 'lg')}
      <div><strong>${u.name}</strong><div class="meta">${u.email}</div></div>
    </section>

    <ul class="list card nav-list">
      <li><a href="/bestellingen">${icon('list')} Mijn bestellingen</a></li>
      <li><a href="/aanbieder">${icon('printer')} ${u.provider_id ? 'Aanbiederdashboard' : 'Word aanbieder'}</a></li>
      ${u.provider_id ? html`<li><a href="/aanbieders/${u.provider_id}">${icon('user')} Mijn openbare profiel</a></li>` : ''}
    </ul>

    <section>
      <h2>Gegevens</h2>
      ${errorBox(error)}
      <form method="post" action="/account" class="form card">
        <label>Naam<input name="naam" value="${u.name}" required maxlength="60" autocomplete="name"></label>
        <label>Plaats${citySelect('plaats', u.city, { required: false, placeholder: 'Geen plaats gekozen' })}
          <span class="hint">Hiermee tonen we de afstand tot aanbieders.</span></label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
    </section>

    <form method="post" action="/uitloggen"><button class="btn btn-block">Uitloggen</button></form>
    <p class="muted small center">${config.siteName} · demo-versie</p>`;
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
