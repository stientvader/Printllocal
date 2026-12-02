import { Router } from 'express';
import { get, run } from '../db.js';
import { config } from '../config.js';
import { html, money } from '../html.js';
import { layout, icon, rating, statusBadge, pageHead, citySelect, errorBox, checked } from '../views.js';
import { requireUser } from '../services/auth.js';
import { flash } from '../flash.js';
import { isCity } from '../cities.js';
import { getProvider, printersOf, materialsOf } from '../services/providers.js';
import { ordersAsProvider } from '../services/orders.js';
import { splitColors, ValidationError } from '../services/quotes.js';
import { MATERIALS, TECH_LABELS } from '../../shared/estimate.js';

export const router = Router();
router.use('/aanbieder', requireUser);

// ---------------------------------------------------------------- invoer

function text(value, label, { min = 0, max }) {
  const s = String(value ?? '').trim();
  if (s.length < min) throw new ValidationError(`Vul ${label} in.`);
  if (s.length > max) throw new ValidationError(`${label} is te lang (max. ${max} tekens).`);
  return s;
}

function int(value, label, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${label} moet tussen ${min} en ${max} liggen.`);
  return n;
}

/** "1,50" of "1.50" euro -> 150 cent */
function euros(value, label, minEur, maxEur) {
  const n = Number(String(value ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < minEur || n > maxEur) throw new ValidationError(`${label} moet tussen € ${minEur} en € ${maxEur} liggen.`);
  return Math.round(n * 100);
}

const euroValue = (cents) => (cents / 100).toFixed(2).replace('.', ',');

/** Voert een formulieractie uit en gaat terug naar de instellingen, met melding. */
const settingsAction = (handler, okMessage) => (req, res) => {
  if (!req.user.provider_id) return res.redirect(303, '/aanbieder');
  try {
    handler(req, req.user.provider_id);
    flash(res, okMessage);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    flash(res, err.message, 'error');
  }
  res.redirect(303, req.body.terug === 'dashboard' ? '/aanbieder' : '/aanbieder/profiel');
};

// ---------------------------------------------------------------- start / dashboard

function startPage(req, res, { error = '', values = {} } = {}) {
  const body = html`
    ${pageHead('Word aanbieder', { sub: 'Verdien aan de uren dat je printer stilstaat.' })}
    <ol class="steps">
      <li><span class="step-n">1</span><div><strong>Maak je profiel</strong><p>Voeg je printers, materialen en tarieven toe.</p></div></li>
      <li><span class="step-n">2</span><div><strong>Ontvang opdrachten</strong><p>Klanten zien direct jouw prijs en kiezen jou uit.</p></div></li>
      <li><span class="step-n">3</span><div><strong>Print en lever</strong><p>Na ontvangst krijg je uitbetaald, min ${config.platformFeePct}% commissie.</p></div></li>
    </ol>
    ${errorBox(error)}
    <form method="post" action="/aanbieder/start" class="form card">
      <label>Naam op je profiel<input name="naam" value="${values.naam ?? req.user.name}" required maxlength="60"></label>
      <label>Plaats${citySelect('plaats', values.plaats ?? req.user.city)}</label>
      <label>Over jou <span class="muted">(optioneel)</span>
        <textarea name="bio" rows="3" maxlength="600" placeholder="Wat print je graag, hoeveel ervaring heb je?">${values.bio ?? ''}</textarea></label>
      <button class="btn btn-primary btn-large">Profiel aanmaken</button>
    </form>`;
  res.send(layout(req, { title: 'Word aanbieder', body, active: 'account' }));
}

router.get('/aanbieder', (req, res) => {
  if (!req.user.provider_id) return startPage(req, res);
  const p = getProvider(req.user.provider_id);
  const orders = ordersAsProvider(p.id);
  const todo = orders.filter((o) => o.status === 'paid' || o.status === 'printing');
  const sum = (statuses) => orders.filter((o) => statuses.includes(o.status)).reduce((t, o) => t + o.payout_cents, 0);
  const missing = [p.printer_count ? '' : 'een printer', p.material_keys ? '' : 'een materiaal'].filter(Boolean);

  const body = html`
    ${pageHead('Dashboard', { sub: p.display_name })}
    ${missing.length
      ? html`<div class="notice notice-warn">Je profiel is nog niet zichtbaar voor klanten. Voeg ${missing.join(' en ')} toe.
          <a class="link" href="/aanbieder/profiel">Profiel afmaken</a></div>`
      : ''}

    <section class="card availability">
      <div><strong>${p.available ? 'Je bent beschikbaar' : 'Je staat op pauze'}</strong>
        <div class="meta">${p.available ? `Klanten kunnen je kiezen · levertijd ± ${p.lead_time_days} werkdagen` : 'Je krijgt geen nieuwe opdrachten'}</div></div>
      <form method="post" action="/aanbieder/beschikbaar">
        <input type="hidden" name="terug" value="dashboard">
        <input type="hidden" name="beschikbaar" value="${p.available ? '0' : '1'}">
        <button class="btn btn-small">${p.available ? 'Pauzeer' : 'Hervat'}</button>
      </form>
    </section>

    <div class="tiles">
      <div class="tile"><span>Te doen</span><strong>${todo.length}</strong></div>
      <div class="tile"><span>Gereserveerd</span><strong>${money(sum(['paid', 'printing', 'shipped']))}</strong></div>
      <div class="tile"><span>Uitbetaald</span><strong>${money(sum(['completed']))}</strong></div>
      <div class="tile"><span>Beoordeling</span><strong>${rating(p.rating, p.review_count)}</strong></div>
    </div>

    <section>
      <div class="row-between"><h2>Actie nodig</h2><a class="link" href="/bestellingen?rol=aanbieder">Alle opdrachten</a></div>
      ${todo.length
        ? html`<div class="stack">${todo.map((o) => html`<a class="card order-card" href="/bestellingen/${o.id}">
            <div class="row-between"><strong>${o.filename}</strong>${statusBadge(o)}</div>
            <div class="row-between"><span class="meta">#${o.id} · ${o.customer_name} · ${MATERIALS[o.material].label}</span><strong>${money(o.payout_cents)}</strong></div>
          </a>`)}</div>`
        : html`<p class="muted">Geen openstaande opdrachten.</p>`}
    </section>

    <ul class="list card nav-list">
      <li><a href="/aanbieder/profiel">${icon('printer')} Printers, materialen en tarieven</a></li>
      <li><a href="/aanbieders/${p.id}">${icon('user')} Mijn openbare profiel</a></li>
    </ul>`;
  res.send(layout(req, { title: 'Dashboard', body, active: 'account' }));
});

router.post('/aanbieder/start', (req, res) => {
  if (req.user.provider_id) return res.redirect(303, '/aanbieder');
  try {
    const name = text(req.body.naam, 'een naam', { min: 2, max: 60 });
    const city = String(req.body.plaats || '');
    if (!isCity(city)) throw new ValidationError('Kies een plaats uit de lijst.');
    const bio = text(req.body.bio, 'De tekst over jou', { max: 600 });
    run('INSERT INTO providers (user_id, display_name, city, bio) VALUES (?, ?, ?, ?)', req.user.id, name, city, bio);
    flash(res, 'Je profiel is aangemaakt. Voeg nu je printer en materialen toe.');
    res.redirect(303, '/aanbieder/profiel');
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    startPage(req, res.status(400), { error: err.message, values: req.body });
  }
});

// ---------------------------------------------------------------- instellingen

const removeButton = (action, label) => html`
  <form method="post" action="${action}"><button class="btn btn-small btn-quiet" aria-label="${label}" data-confirm="${label}?">Verwijder</button></form>`;

router.get('/aanbieder/profiel', (req, res) => {
  if (!req.user.provider_id) return res.redirect('/aanbieder');
  const p = getProvider(req.user.provider_id);
  const printers = printersOf(p.id);
  const materials = materialsOf(p.id);

  const body = html`
    ${pageHead('Mijn aanbod', { back: '/aanbieder' })}

    <section>
      <h2>Printers</h2>
      ${printers.length
        ? html`<ul class="list card">${printers.map((pr) => html`<li>
            <div><strong>${pr.name}</strong><div class="meta">${TECH_LABELS[pr.technology]} · ${pr.build_x} × ${pr.build_y} × ${pr.build_z} mm</div></div>
            ${removeButton(`/aanbieder/printers/${pr.id}/verwijderen`, `${pr.name} verwijderen`)}</li>`)}</ul>`
        : html`<p class="muted">Nog geen printer. Zonder printer krijg je geen opdrachten.</p>`}
      <form method="post" action="/aanbieder/printers" class="form card">
        <strong>Printer toevoegen</strong>
        <label>Merk en model<input name="naam" required maxlength="60" placeholder="Bijv. Prusa MK4"></label>
        <label>Techniek<select name="techniek">${Object.entries(TECH_LABELS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <fieldset>
          <legend>Bouwvolume in mm</legend>
          <div class="row-3">
            <label>Breedte<input type="number" name="x" required min="20" max="2000" inputmode="numeric" placeholder="220"></label>
            <label>Diepte<input type="number" name="y" required min="20" max="2000" inputmode="numeric" placeholder="220"></label>
            <label>Hoogte<input type="number" name="z" required min="20" max="2000" inputmode="numeric" placeholder="250"></label>
          </div>
        </fieldset>
        <button class="btn btn-primary">Printer toevoegen</button>
      </form>
    </section>

    <section>
      <h2>Materialen</h2>
      ${materials.length
        ? html`<ul class="list card">${materials.map((m) => html`<li>
            <div><strong>${MATERIALS[m.material]?.label ?? m.material}</strong> <span class="muted">${money(m.price_per_kg_cents)} / kg</span>
              <div class="meta">${splitColors(m.colors).join(', ') || 'Geen kleuren opgegeven'}</div></div>
            ${removeButton(`/aanbieder/materialen/${m.id}/verwijderen`, `${MATERIALS[m.material]?.label ?? m.material} verwijderen`)}</li>`)}</ul>`
        : html`<p class="muted">Nog geen materiaal. Klanten kiezen een materiaal en zien alleen aanbieders die dat hebben.</p>`}
      <form method="post" action="/aanbieder/materialen" class="form card">
        <strong>Materiaal toevoegen of aanpassen</strong>
        <div class="row-2">
          <label>Materiaal<select name="materiaal">${Object.entries(MATERIALS).map(([k, m]) => html`<option value="${k}">${m.label}</option>`)}</select></label>
          <label>Prijs per kg (€)<input name="prijs" required inputmode="decimal" placeholder="40,00"></label>
        </div>
        <label>Kleuren<input name="kleuren" maxlength="200" placeholder="zwart, wit, rood">
          <span class="hint">Gescheiden door komma's. De klant kiest hieruit.</span></label>
        <button class="btn btn-primary">Materiaal opslaan</button>
      </form>
    </section>

    <section>
      <h2>Tarieven en levering</h2>
      <form method="post" action="/aanbieder/tarieven" class="form card">
        <p class="hint">De klant betaalt: gewicht × prijs per kg + printtijd × uurtarief + starttarief. ${config.siteName} houdt ${config.platformFeePct}% commissie in op de printprijs.</p>
        <div class="row-2">
          <label>Uurtarief (€)<input name="uurtarief" value="${euroValue(p.hourly_rate_cents)}" required inputmode="decimal"></label>
          <label>Starttarief (€)<input name="starttarief" value="${euroValue(p.startup_fee_cents)}" required inputmode="decimal"></label>
        </div>
        <label>Levertijd in werkdagen<input type="number" name="levertijd" value="${p.lead_time_days}" required min="1" max="30" inputmode="numeric"></label>
        <label class="check"><input type="checkbox" name="ophalen" value="1"${checked(p.offers_pickup)}> Klanten kunnen ophalen in ${p.city}</label>
        <label class="check"><input type="checkbox" name="verzenden" value="1"${checked(p.offers_shipping)}> Ik verzend ook</label>
        <label>Verzendkosten (€)<input name="verzendkosten" value="${euroValue(p.shipping_fee_cents)}" required inputmode="decimal"></label>
        <label>Opmerking over beschikbaarheid <span class="muted">(optioneel)</span>
          <input name="opmerking" value="${p.availability_note}" maxlength="140" placeholder="Bijv. ik print vooral in het weekend"></label>
        <label class="check"><input type="checkbox" name="beschikbaar" value="1"${checked(p.available)}> Beschikbaar voor nieuwe opdrachten</label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
    </section>

    <section>
      <h2>Profiel</h2>
      <form method="post" action="/aanbieder/profiel" class="form card">
        <label>Naam op je profiel<input name="naam" value="${p.display_name}" required maxlength="60"></label>
        <label>Plaats${citySelect('plaats', p.city)}</label>
        <label>Over jou<textarea name="bio" rows="4" maxlength="600">${p.bio}</textarea></label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
    </section>`;
  res.send(layout(req, { title: 'Mijn aanbod', body, active: 'account' }));
});

router.post('/aanbieder/profiel', settingsAction((req, id) => {
  const name = text(req.body.naam, 'een naam', { min: 2, max: 60 });
  const city = String(req.body.plaats || '');
  if (!isCity(city)) throw new ValidationError('Kies een plaats uit de lijst.');
  const bio = text(req.body.bio, 'De tekst over jou', { max: 600 });
  run('UPDATE providers SET display_name = ?, city = ?, bio = ? WHERE id = ?', name, city, bio, id);
}, 'Je profiel is opgeslagen.'));

router.post('/aanbieder/tarieven', settingsAction((req, id) => {
  const b = req.body;
  const pickup = b.ophalen ? 1 : 0;
  const shipping = b.verzenden ? 1 : 0;
  if (!pickup && !shipping) throw new ValidationError('Kies minstens één manier van leveren: ophalen of verzenden.');
  run(
    `UPDATE providers SET hourly_rate_cents = ?, startup_fee_cents = ?, lead_time_days = ?, offers_pickup = ?,
            offers_shipping = ?, shipping_fee_cents = ?, availability_note = ?, available = ? WHERE id = ?`,
    euros(b.uurtarief, 'Het uurtarief', 0, 50),
    euros(b.starttarief, 'Het starttarief', 0, 100),
    int(b.levertijd, 'De levertijd', 1, 30),
    pickup, shipping,
    euros(b.verzendkosten, 'De verzendkosten', 0, 100),
    text(b.opmerking, 'De opmerking', { max: 140 }),
    b.beschikbaar ? 1 : 0,
    id,
  );
}, 'Je tarieven zijn opgeslagen.'));

router.post('/aanbieder/beschikbaar', settingsAction((req, id) => {
  run('UPDATE providers SET available = ? WHERE id = ?', req.body.beschikbaar === '1' ? 1 : 0, id);
}, 'Je beschikbaarheid is aangepast.'));

router.post('/aanbieder/printers', settingsAction((req, id) => {
  const b = req.body;
  if (!Object.hasOwn(TECH_LABELS, String(b.techniek))) throw new ValidationError('Kies een techniek.');
  if (get('SELECT COUNT(*) AS n FROM printers WHERE provider_id = ?', id).n >= 20) throw new ValidationError('Je kunt maximaal 20 printers toevoegen.');
  run(
    'INSERT INTO printers (provider_id, name, technology, build_x, build_y, build_z) VALUES (?, ?, ?, ?, ?, ?)',
    id, text(b.naam, 'het merk en model', { min: 2, max: 60 }), b.techniek,
    int(b.x, 'De breedte', 20, 2000), int(b.y, 'De diepte', 20, 2000), int(b.z, 'De hoogte', 20, 2000),
  );
}, 'Printer toegevoegd.'));

// provider_id in de WHERE: je kunt alleen je eigen printers en materialen verwijderen.
router.post('/aanbieder/printers/:id/verwijderen', settingsAction((req, id) => {
  run('DELETE FROM printers WHERE id = ? AND provider_id = ?', Number(req.params.id), id);
}, 'Printer verwijderd.'));

router.post('/aanbieder/materialen', settingsAction((req, id) => {
  const b = req.body;
  const material = String(b.materiaal);
  if (!Object.hasOwn(MATERIALS, material)) throw new ValidationError('Kies een materiaal.');
  const price = euros(b.prijs, 'De prijs per kg', 1, 1000);
  const colors = splitColors(text(b.kleuren, 'De kleurenlijst', { max: 200 })).slice(0, 20).join(', ');
  run(
    `INSERT INTO provider_materials (provider_id, material, price_per_kg_cents, colors) VALUES (?, ?, ?, ?)
     ON CONFLICT (provider_id, material) DO UPDATE SET price_per_kg_cents = excluded.price_per_kg_cents, colors = excluded.colors`,
    id, material, price, colors,
  );
}, 'Materiaal opgeslagen.'));

router.post('/aanbieder/materialen/:id/verwijderen', settingsAction((req, id) => {
  run('DELETE FROM provider_materials WHERE id = ? AND provider_id = ?', Number(req.params.id), id);
}, 'Materiaal verwijderd.'));
