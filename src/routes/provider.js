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
import { openRequestsFor } from '../services/requests.js';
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
  const s = String(value ?? '').replace(/[€\s]|euro/gi, '').replace(',', '.');
  if (!s) throw new ValidationError(`Vul ${label.toLowerCase()} in, bijv. 2,50.`);
  const n = Number(s);
  if (!Number.isFinite(n)) throw new ValidationError(`${label}: typ alleen een bedrag, bijv. 2,50.`);
  if (n < minEur || n > maxEur) throw new ValidationError(`${label} moet tussen € ${minEur} en € ${maxEur} liggen.`);
  return Math.round(n * 100);
}

const euroValue = (cents) => (cents / 100).toFixed(2).replace('.', ',');

/** Voert een formulieractie uit en gaat terug naar de instellingen, met melding. */
const settingsAction = (handler, okMessage, section = '') => (req, res) => {
  if (!req.user.provider_id) return res.redirect(303, '/aanbieder');
  let next = req.body.terug === 'dashboard' ? '/aanbieder' : '/aanbieder/profiel';
  try {
    next = handler(req, req.user.provider_id) || next;
    flash(res, typeof okMessage === 'function' ? okMessage(req) : okMessage);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    // Op de instellingenpagina tonen we de fout bij het formulier zelf, met wat er was ingevuld.
    if (section && req.body.terug !== 'dashboard') return profilePage(req, res.status(400), { section, error: err.message, values: req.body });
    flash(res, err.message, 'error');
  }
  res.redirect(303, next);
};

/** Wat een nieuwe aanbieder nog moet doen voordat klanten hem zien. */
function setupSteps(p) {
  return [
    ['Printer toevoegen', p.printer_count > 0],
    ['Materiaal met prijs per kg', !!p.material_keys],
    ['Tarieven nakijken en opslaan', !!p.rates_confirmed],
  ];
}
const setupDone = (p) => setupSteps(p).every(([, done]) => done);

function setupNotice(p) {
  if (p.available) return '';
  if (!setupDone(p)) {
    return html`<section class="card setup">
      <h2>Je profiel is nog niet zichtbaar</h2>
      <ol class="checklist">${setupSteps(p).map(([label, done]) => html`<li class="${done ? 'is-done' : ''}">${label}</li>`)}</ol>
      <p class="hint">Daarna zet je jezelf aan en zien klanten je prijs.</p>
    </section>`;
  }
  return '';
}

/** Voorbeeldprijs bij de tarieven: zo ziet de aanbieder wat de klant betaalt en wat hij overhoudt. */
const EXAMPLE = { grams: 50, hours: 3 };
function rateExample(p, materials, values) {
  const kg = materials[0]?.price_per_kg_cents ?? 2500;
  const others = get(
    `SELECT COUNT(*) AS n, MIN(hourly_rate_cents) AS h1, MAX(hourly_rate_cents) AS h2, MIN(startup_fee_cents) AS s1, MAX(startup_fee_cents) AS s2
       FROM providers WHERE available = 1 AND id != ?`,
    p.id,
  );
  const hourly = Math.round(Number(String(values.uurtarief ?? '').replace(',', '.')) * 100) || p.hourly_rate_cents;
  const startup = Math.round(Number(String(values.starttarief ?? '').replace(',', '.')) * 100) || p.startup_fee_cents;
  const total = Math.round((EXAMPLE.grams * kg) / 1000 + EXAMPLE.hours * hourly + startup);
  const net = total - Math.round((total * config.platformFeePct) / 100);
  return html`<div class="rate-example" data-rate-example data-kg="${kg}" data-grams="${EXAMPLE.grams}" data-hours="${EXAMPLE.hours}" data-pct="${config.platformFeePct}">
    <p>Voorbeeld: een print van ${EXAMPLE.grams} gram die ${EXAMPLE.hours} uur duurt${materials[0] ? ` in ${MATERIALS[materials[0].material]?.label ?? ''}` : ''}.
      De klant betaalt <strong data-ex-total>${money(total)}</strong>, jij krijgt <strong data-ex-net>${money(net)}</strong>.</p>
    ${others.n >= 3
      ? html`<p class="hint">Andere printers vragen ${money(others.h1)} tot ${money(others.h2)} per uur en ${money(others.s1)} tot ${money(others.s2)} starttarief.</p>`
      : ''}
  </div>`;
}

// ---------------------------------------------------------------- start / dashboard

function startPage(req, res, { error = '', values = {} } = {}) {
  const body = html`
    ${pageHead('Word aanbieder', { sub: `Print voor de buurt tegen je eigen tarief. ${config.siteName} houdt ${config.platformFeePct}% commissie in.` })}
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
  const todo = orders.filter((o) => o.status === 'paid' || o.status === 'printing' || (o.status === 'shipped' && o.delivery === 'pickup' && !o.handed_over_at));
  const openRequests = openRequestsFor(p).filter((r) => !r.myOffer).length;
  const sum = (statuses) => orders.filter((o) => statuses.includes(o.status)).reduce((t, o) => t + o.payout_cents, 0);
  const ready = setupDone(p);

  const body = html`
    ${pageHead('Opdrachten', { sub: p.display_name })}
    ${setupNotice(p)}

    <section class="card availability">
      <div><strong>${p.available ? 'Je bent beschikbaar' : orders.length ? 'Je staat op pauze' : 'Je staat nog uit'}</strong>
        <div class="meta">${p.available ? `Levertijd ± ${p.lead_time_days} werkdagen` : ready ? 'Klanten zien je pas als je jezelf aanzet' : 'Maak eerst je profiel af'}</div></div>
      ${p.available || ready
        ? html`<form method="post" action="/aanbieder/beschikbaar">
            <input type="hidden" name="terug" value="dashboard">
            <input type="hidden" name="beschikbaar" value="${p.available ? '0' : '1'}">
            <button class="btn btn-small${p.available ? '' : ' btn-accent'}">${p.available ? 'Pauzeer' : orders.length ? 'Hervat' : 'Zet me aan'}</button>
          </form>`
        : html`<a class="btn btn-small" href="/aanbieder/profiel">Afmaken</a>`}
    </section>

    <div class="tiles">
      <div class="tile"><span>Te ontvangen</span><strong>${money(sum(['paid', 'printing', 'shipped']))}</strong></div>
      <div class="tile"><span>Uitbetaald</span><strong>${money(sum(['completed']))}</strong></div>
      <div class="tile"><span>Beoordeling</span><strong>${rating(p.rating, p.review_count)}</strong></div>
    </div>

    <section>
      <div class="row-between"><h2>Te doen${todo.length ? ` (${todo.length})` : ''}</h2><a class="link" href="/bestellingen?rol=aanbieder">Alle opdrachten</a></div>
      ${todo.length
        ? html`<div class="stack">${todo.map((o) => html`<a class="card order-card" href="/bestellingen/${o.id}">
            <div class="row-between"><strong>${o.filename}</strong>${statusBadge(o, 'provider')}</div>
            <div class="row-between"><span class="meta">#${o.id} · ${o.customer_name} · ${MATERIALS[o.material].label}</span><strong>${money(o.payout_cents)}</strong></div>
          </a>`)}</div>`
        : openRequests
          ? html`<p class="muted">Geen bestellingen. Er ${openRequests === 1 ? 'staat 1 aanvraag' : `staan ${openRequests} aanvragen`} open waar je een offerte op kunt sturen: <a class="link" href="/aanvragen">bekijk ${openRequests === 1 ? 'de aanvraag' : 'de aanvragen'}</a>.</p>`
          : html`<p class="muted">Niets te doen.</p>`}
    </section>

    <ul class="list card nav-list">
      <li><a href="/aanvragen">${icon('bolt')} Aanvragen${openRequests ? html` <span class="badge-count">${openRequests}</span>` : ''}</a></li>
      <li><a href="/aanbieder/profiel">${icon('printer')} Mijn aanbod</a></li>
      <li><a href="/aanbieders/${p.id}">${icon('user')} Mijn openbare profiel</a></li>
    </ul>`;
  res.send(layout(req, { title: 'Opdrachten', body, active: 'orders' }));
});

router.post('/aanbieder/start', (req, res) => {
  if (req.user.provider_id) return res.redirect(303, '/aanbieder');
  try {
    const name = text(req.body.naam, 'een naam', { min: 2, max: 60 });
    const city = String(req.body.plaats || '');
    if (!isCity(city)) throw new ValidationError('Kies een plaats uit de lijst.');
    const bio = text(req.body.bio, 'De tekst over jou', { max: 600 });
    run('INSERT INTO providers (user_id, display_name, city, bio, available, rates_confirmed) VALUES (?, ?, ?, ?, 0, 0)', req.user.id, name, city, bio);
    flash(res, 'Je profiel is aangemaakt. Voeg nu je printer, materialen en tarieven toe.');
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
  profilePage(req, res);
});

function profilePage(req, res, { section = '', error = '', values = {} } = {}) {
  const p = getProvider(req.user.provider_id);
  const printers = printersOf(p.id);
  const materials = materialsOf(p.id);
  const at = (name) => (section === name ? errorBox(error) : '');
  const v = (name, key, fallback) => (section === name && values[key] !== undefined ? values[key] : fallback);

  const body = html`
    ${pageHead('Mijn aanbod', { back: '/aanbieder' })}
    ${setupNotice(p)}

    <section>
      <h2>Printers</h2>
      ${printers.length
        ? html`<ul class="list card">${printers.map((pr) => html`<li>
            <div><strong>${pr.name}</strong><div class="meta">${TECH_LABELS[pr.technology]} · ${pr.build_x} × ${pr.build_y} × ${pr.build_z} mm</div></div>
            ${removeButton(`/aanbieder/printers/${pr.id}/verwijderen`, `${pr.name} verwijderen`)}</li>`)}</ul>`
        : ''}
      <details class="advanced"${printers.length && section !== 'printer' ? '' : html` open`}>
        <summary>Printer toevoegen</summary>
      <form method="post" action="/aanbieder/printers" class="form">
        ${at('printer')}
        <label>Merk en model<input name="naam" value="${v('printer', 'naam', '')}" required maxlength="60" placeholder="Bijv. Prusa MK4"></label>
        <label>Techniek<select name="techniek">${Object.entries(TECH_LABELS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <fieldset>
          <legend>Bouwvolume in mm</legend>
          <div class="row-3">
            <label>Breedte<input type="number" name="x" required min="20" max="2000" inputmode="numeric" placeholder="220"></label>
            <label>Diepte<input type="number" name="y" required min="20" max="2000" inputmode="numeric" placeholder="220"></label>
            <label>Hoogte<input type="number" name="z" required min="20" max="2000" inputmode="numeric" placeholder="250"></label>
          </div>
        </fieldset>
        <button class="btn btn-primary">Toevoegen</button>
      </form>
      </details>
    </section>

    <section>
      <h2>Materialen</h2>
      ${materials.length
        ? html`<ul class="list card">${materials.map((m) => html`<li>
            <div><strong>${MATERIALS[m.material]?.label ?? m.material}</strong> <span class="muted">${money(m.price_per_kg_cents)} / kg</span>
              <div class="meta">${splitColors(m.colors).join(', ') || 'Geen kleuren opgegeven'}</div></div>
            ${removeButton(`/aanbieder/materialen/${m.id}/verwijderen`, `${MATERIALS[m.material]?.label ?? m.material} verwijderen`)}</li>`)}</ul>`
        : ''}
      <details class="advanced"${materials.length >= 2 && section !== 'materiaal' ? '' : html` open`}>
        <summary>Materiaal toevoegen of aanpassen</summary>
      <form method="post" action="/aanbieder/materialen" class="form">
        ${at('materiaal')}
        <div class="row-2">
          <label>Materiaal<select name="materiaal">${Object.entries(MATERIALS).map(([k, m]) => html`<option value="${k}"${v('materiaal', 'materiaal', '') === k ? html` selected` : ''}>${m.label}</option>`)}</select></label>
          <label>Prijs per kg (€)<input name="prijs" value="${v('materiaal', 'prijs', '')}" required inputmode="decimal" placeholder="40,00"></label>
        </div>
        <label>Kleuren<input name="kleuren" value="${v('materiaal', 'kleuren', '')}" maxlength="200" placeholder="zwart, wit, rood">
          <span class="hint">Met komma's ertussen.</span></label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
      </details>
    </section>

    <section>
      <h2 id="tarieven">Tarieven en levering</h2>
      <form method="post" action="/aanbieder/tarieven" class="form card">
        ${at('tarieven')}
        <p class="hint">Prijs voor de klant: gewicht × prijs per kg + printtijd × uurtarief + starttarief. Daar gaat ${config.platformFeePct}% commissie af.</p>
        <div class="row-2">
          <label>Uurtarief (€)<input name="uurtarief" value="${v('tarieven', 'uurtarief', euroValue(p.hourly_rate_cents))}" required inputmode="decimal">
            <span class="hint">Voor de printer en stroom.</span></label>
          <label>Starttarief (€)<input name="starttarief" value="${v('tarieven', 'starttarief', euroValue(p.startup_fee_cents))}" required inputmode="decimal">
            <span class="hint">Per opdracht: voorbereiden en nawerk.</span></label>
        </div>
        ${rateExample(p, materials, section === 'tarieven' ? values : {})}
        <label>Levertijd in werkdagen<input type="number" name="levertijd" value="${v('tarieven', 'levertijd', p.lead_time_days)}" required min="1" max="30" inputmode="numeric"></label>
        <label class="check"><input type="checkbox" name="ophalen" value="1"${checked(p.offers_pickup)}> Klanten kunnen ophalen in ${p.city}</label>
        <label class="check"><input type="checkbox" name="verzenden" value="1"${checked(p.offers_shipping)}> Ik verzend ook</label>
        <p class="hint">Verzenden: Printllocal regelt en betaalt het label. Jij pakt in en brengt het naar een afgiftepunt.</p>
        <label>Opmerking op je profiel <span class="muted">(optioneel)</span>
          <input name="opmerking" value="${p.availability_note}" maxlength="140" placeholder="Bijv. ik print vooral in het weekend"></label>
        <button class="btn btn-primary">${p.rates_confirmed ? 'Opslaan' : 'Tarieven opslaan'}</button>
      </form>
    </section>

    <section>
      <h2>Profiel</h2>
      <form method="post" action="/aanbieder/profiel" class="form card">
        ${at('profiel')}
        <label>Naam op je profiel<input name="naam" value="${v('profiel', 'naam', p.display_name)}" required maxlength="60"></label>
        <label>Plaats${citySelect('plaats', p.city)}</label>
        <label>Over jou<textarea name="bio" rows="4" maxlength="600">${p.bio}</textarea></label>
        <button class="btn btn-primary">Opslaan</button>
      </form>
    </section>`;
  res.send(layout(req, { title: 'Mijn aanbod', body, active: 'account' }));
}

router.post('/aanbieder/profiel', settingsAction((req, id) => {
  const name = text(req.body.naam, 'een naam', { min: 2, max: 60 });
  const city = String(req.body.plaats || '');
  if (!isCity(city)) throw new ValidationError('Kies een plaats uit de lijst.');
  const bio = text(req.body.bio, 'De tekst over jou', { max: 600 });
  run('UPDATE providers SET display_name = ?, city = ?, bio = ? WHERE id = ?', name, city, bio, id);
}, 'Je profiel is opgeslagen.', 'profiel'));

router.post('/aanbieder/tarieven', settingsAction((req, id) => {
  const b = req.body;
  const pickup = b.ophalen ? 1 : 0;
  const shipping = b.verzenden ? 1 : 0;
  if (!pickup && !shipping) throw new ValidationError('Kies minstens één manier van leveren: ophalen of verzenden.');
  run(
    `UPDATE providers SET hourly_rate_cents = ?, startup_fee_cents = ?, lead_time_days = ?, offers_pickup = ?,
            offers_shipping = ?, availability_note = ? WHERE id = ?`,
    euros(b.uurtarief, 'Het uurtarief', 0, 50),
    euros(b.starttarief, 'Het starttarief', 0, 100),
    int(b.levertijd, 'De levertijd', 1, 30),
    pickup, shipping,
    text(b.opmerking, 'De opmerking', { max: 140 }),
    id,
  );
  const first = !getProvider(id).rates_confirmed;
  run('UPDATE providers SET rates_confirmed = 1 WHERE id = ?', id);
  // De eerste keer: terug naar het dashboard, waar hij zichzelf aanzet.
  if (first && setupDone(getProvider(id))) return '/aanbieder';
}, (req) => (setupDone(getProvider(req.user.provider_id)) && !getProvider(req.user.provider_id).available
  ? 'Je tarieven zijn opgeslagen. Je profiel is klaar: zet jezelf aan om opdrachten te krijgen.'
  : 'Je tarieven zijn opgeslagen.'), 'tarieven'));

router.post('/aanbieder/beschikbaar', settingsAction((req, id) => {
  const on = req.body.beschikbaar === '1';
  if (on && !setupDone(getProvider(id))) throw new ValidationError('Maak eerst je profiel af: een printer, een materiaal en je tarieven.');
  run('UPDATE providers SET available = ? WHERE id = ?', on ? 1 : 0, id);
}, (req) => (req.body.beschikbaar === '1' ? 'Je staat aan. Klanten zien nu je prijzen.' : 'Je staat op pauze. Lopende opdrachten gaan gewoon door.')));

router.post('/aanbieder/printers', settingsAction((req, id) => {
  const b = req.body;
  if (!Object.hasOwn(TECH_LABELS, String(b.techniek))) throw new ValidationError('Kies een techniek.');
  if (get('SELECT COUNT(*) AS n FROM printers WHERE provider_id = ?', id).n >= 20) throw new ValidationError('Je kunt maximaal 20 printers toevoegen.');
  run(
    'INSERT INTO printers (provider_id, name, technology, build_x, build_y, build_z) VALUES (?, ?, ?, ?, ?, ?)',
    id, text(b.naam, 'het merk en model', { min: 2, max: 60 }), b.techniek,
    int(b.x, 'De breedte', 20, 2000), int(b.y, 'De diepte', 20, 2000), int(b.z, 'De hoogte', 20, 2000),
  );
}, 'Printer toegevoegd.', 'printer'));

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
}, 'Materiaal opgeslagen.', 'materiaal'));

router.post('/aanbieder/materialen/:id/verwijderen', settingsAction((req, id) => {
  run('DELETE FROM provider_materials WHERE id = ? AND provider_id = ?', Number(req.params.id), id);
}, 'Materiaal verwijderd.'));
