import { Router, raw as rawBody, json as jsonBody } from 'express';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { get, run, uploadDir } from '../db.js';
import { config } from '../config.js';
import { html, json, money, duration, weight, number, layer } from '../html.js';
import { layout, icon, avatar, rating, pageHead, citySelect, checked } from '../views.js';
import { rateLimit } from '../services/auth.js';
import { isCity } from '../cities.js';
import { getOffers, parseOptions, parseClientMetrics, modelMetrics, ValidationError } from '../services/quotes.js';
import { analyzeMesh, MeshError } from '../../shared/mesh.js';
import { MATERIALS, QUALITIES, INFILLS, LIMITS, PURPOSES, matchingPurpose } from '../../shared/estimate.js';
import { sampleStl, SAMPLE_FILENAME } from '../sample.js';

export const router = Router();

const TOKEN = /^[0-9a-f]{32}$/;
const modelByToken = (token) => (TOKEN.test(String(token)) ? get('SELECT * FROM models WHERE token = ?', String(token)) : undefined);
export const modelPath = (model) => path.join(uploadDir, `${model.token}.${model.format}`);

const pill = (name, value, title, hint, isChecked) => html`
  <label class="pill"><input type="radio" name="${name}" value="${value}"${checked(isChecked)}>
    <span><strong>${title}</strong><small>${hint}</small></span></label>`;

router.get('/nieuw', (req, res) => {
  const model = modelByToken(req.query.model);
  let options;
  try {
    // Zonder keuze in de link beginnen we bij het meest gekozen doel.
    const first = PURPOSES.binnen;
    options = parseOptions(req.query.materiaal ? req.query : { ...req.query, doel: 'binnen', materiaal: first.material, kwaliteit: first.quality, vulling: first.infill });
  } catch {
    options = parseOptions({});
  }
  const purpose = options.purpose || matchingPurpose(options);
  const city = isCity(String(req.query.plaats)) ? String(req.query.plaats) : req.user?.city || '';

  const cfg = {
    maxBytes: config.maxUploadBytes,
    sampleUrl: `/voorbeeld/${SAMPLE_FILENAME}`,
    model: model ? { token: model.token, filename: model.filename } : null,
  };

  const body = html`
    ${pageHead('Nieuwe printopdracht', { sub: 'Upload je model en zie direct wat het kost.' })}

    <section id="pick"${model ? html` hidden` : ''}>
      <label class="dropzone" id="drop">
        <input type="file" id="file" accept=".stl,.obj,model/stl,model/obj" class="visually-hidden">
        ${icon('upload')}
        <strong>Kies een STL- of OBJ-bestand</strong>
        <span class="muted">of sleep het hierheen · max. ${config.maxUploadBytes / 1024 / 1024} MB</span>
      </label>
      <button type="button" class="link center-block" id="sample">Geen bestand bij de hand? Probeer het voorbeeldmodel</button>
    </section>

    <div class="notice notice-error" id="error" role="alert" hidden></div>

    <div id="work" hidden>
      <section class="card model-card">
        <canvas id="viewer" aria-label="3D-voorbeeld van je model"></canvas>
        <div class="row-between model-file">
          <strong id="fname"></strong>
          <button type="button" class="link" id="change">Ander bestand</button>
        </div>
        <div class="upload-state" id="upload-state" hidden><div class="bar"><span id="upload-bar"></span></div><small id="upload-text"></small></div>
        <dl class="stats">
          <div><dt>Afmetingen</dt><dd id="s-size">–</dd></div>
          <div><dt>Gewicht</dt><dd id="s-weight">–</dd></div>
          <div><dt>Printtijd</dt><dd id="s-time">–</dd></div>
        </dl>
      </section>

      <form id="opts" class="options">
        <fieldset>
          <legend>Waar is het voor?</legend>
          <div class="pills pills-1">${Object.entries(PURPOSES).map(([key, p]) => pill('doel', key, p.label, p.hint, key === purpose))}</div>
        </fieldset>
        <p class="advice" id="advice" aria-live="polite"></p>

        <details class="advanced" id="advanced"${purpose ? '' : html` open`}>
          <summary>Zelf materiaal en instellingen kiezen</summary>
          <div class="options">
            <fieldset>
              <legend>Materiaal</legend>
              <div class="pills">${Object.entries(MATERIALS).map(([key, m]) => pill('materiaal', key, m.label, m.hint, key === options.material))}</div>
            </fieldset>
            <fieldset id="fdm-quality">
              <legend>Kwaliteit</legend>
              <div class="pills pills-3">${Object.entries(QUALITIES).map(([key, q]) => pill('kwaliteit', key, q.label, `${layer(q.layer)} lagen`, key === options.quality))}</div>
            </fieldset>
            <fieldset id="fdm-infill">
              <legend>Vulling</legend>
              <div class="pills pills-4">${INFILLS.map((i) => pill('vulling', i.value, i.label, `${i.value}%`, i.value === options.infill))}</div>
            </fieldset>
            <p class="hint" id="resin-note" hidden>Resin wordt massief geprint in lagen van 0,05 mm; kwaliteit en vulling zijn dan niet van toepassing.</p>
            <label>Schaal (%)<input type="number" name="schaal" value="${options.scalePct}" min="${LIMITS.scaleMin}" max="${LIMITS.scaleMax}" step="1" inputmode="numeric" required>
              <span class="hint">100% is de maat uit het bestand. Controleer de afmetingen hierboven.</span></label>
          </div>
        </details>

        <div class="row-2">
          <label>Aantal<input type="number" name="aantal" value="${options.quantity}" min="1" max="${LIMITS.quantityMax}" step="1" inputmode="numeric" required></label>
          <label>Jouw plaats${citySelect('plaats', city, { required: false, placeholder: 'Kies' })}</label>
        </div>
      </form>

      <section>
        <div class="row-between offers-head">
          <h2 id="offers-title">Aanbieders</h2>
          <label class="sort"><span class="visually-hidden">Sorteren</span>
            <select id="sort">
              <option value="prijs">Goedkoopste eerst</option>
              <option value="afstand">Dichtbij eerst</option>
              <option value="beoordeling">Best beoordeeld</option>
            </select></label>
        </div>
        <div id="offers" class="stack" aria-live="polite"></div>
      </section>
    </div>
    <script type="application/json" id="cfg">${json(cfg)}</script>`;
  res.send(layout(req, { title: 'Nieuwe printopdracht', body, active: 'print', scripts: ['/js/nieuw.js'] }));
});

router.get(`/voorbeeld/${SAMPLE_FILENAME}`, (req, res) => {
  res.type('model/stl').set('Cache-Control', 'public, max-age=3600').send(sampleStl());
});

// ---------------------------------------------------------------- API

function sanitizeFilename(name) {
  const base = String(name || '').split(/[\\/]/).pop().replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim();
  return (base || 'model').slice(-100);
}

router.post('/api/modellen', rawBody({ type: () => true, limit: config.maxUploadBytes }), async (req, res) => {
  if (!rateLimit(`upload:${req.ip}`, 40, 60 * 60_000)) {
    return res.status(429).json({ error: 'Je hebt veel bestanden geüpload. Probeer het over een uur opnieuw.' });
  }
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Geen bestand ontvangen.' });

  const filename = sanitizeFilename(req.query.naam);
  let mesh;
  try {
    mesh = analyzeMesh(req.body, filename);
  } catch (err) {
    if (err instanceof MeshError) return res.status(400).json({ error: err.message });
    throw err;
  }

  const token = randomBytes(16).toString('hex');
  await fs.writeFile(path.join(uploadDir, `${token}.${mesh.format}`), req.body);
  run(
    `INSERT INTO models (token, user_id, filename, format, size_bytes, triangles, volume_mm3, area_mm2, size_x, size_y, size_z)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    token, req.user?.id ?? null, filename, mesh.format, req.body.length, mesh.triangles, mesh.volume, mesh.area, ...mesh.size,
  );
  res.status(201).json({ token });
});

// Het token is onraadbaar en werkt als sleutel: wie de link heeft, mag het model zien.
router.get('/api/modellen/:token/bestand', (req, res, next) => {
  const model = modelByToken(req.params.token);
  if (!model) return next();
  res.set('Cache-Control', 'private, no-store');
  res.download(modelPath(model), model.filename);
});

router.post('/api/offertes', jsonBody({ limit: '10kb' }), (req, res) => {
  const src = req.body || {};
  try {
    const options = parseOptions(src);
    const model = src.model ? modelByToken(src.model) : null;
    if (src.model && !model) throw new ValidationError('Dit model is niet (meer) beschikbaar. Upload het opnieuw.');
    const metrics = model ? modelMetrics(model) : parseClientMetrics(src.metrics);
    const city = isCity(String(src.plaats)) ? String(src.plaats) : '';
    const quote = getOffers(metrics, options, { city, sort: String(src.sorteer || 'prijs') });
    // Eigen profiel niet aanbieden: bij jezelf bestellen kan niet.
    const offers = quote.offers.filter((o) => o.providerUserId !== req.user?.id);

    res.json({
      size: quote.estimate.size.map((d) => number(d)).join(' × ') + ' mm',
      weight: weight(quote.totalWeightG),
      time: duration(quote.totalMinutes),
      title: offers.length
        ? `${offers.length} ${offers.length === 1 ? 'aanbieder' : 'aanbieders'} · vanaf ${money(Math.min(...offers.map((o) => o.printCents)))}`
        : 'Geen aanbieders gevonden',
      html: String(offersHtml(tagOffers(offers), quote.tooLarge, options)),
    });
  } catch (err) {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    throw err;
  }
});

const TAGS = { price: 'Goedkoopst', near: 'Dichtbij', top: 'Best beoordeeld' };

/** Markeert de goedkoopste, dichtstbijzijnde en best beoordeelde aanbieder (alleen als er iets te kiezen valt). */
function tagOffers(offers) {
  if (offers.length < 2) return offers;
  const best = (score) => offers.reduce((a, b) => (score(b) < score(a) ? b : a));
  const cheapest = best((o) => o.printCents);
  const nearest = offers.some((o) => o.distanceKm !== null) ? best((o) => o.distanceKm ?? Infinity) : null;
  const rated = offers.filter((o) => o.reviewCount > 0);
  const top = rated.length ? rated.reduce((a, b) => (b.rating > a.rating || (b.rating === a.rating && b.reviewCount > a.reviewCount) ? b : a)) : null;
  return offers.map((o) => ({ ...o, tags: [o === cheapest && 'price', o === nearest && 'near', o === top && 'top'].filter(Boolean) }));
}

function offersHtml(offers, tooLarge, options) {
  if (!offers.length) {
    return html`<div class="empty"><p>${tooLarge
      ? `Dit model past niet in de printers van de ${tooLarge === 1 ? 'aanbieder' : `${tooLarge} aanbieders`} met ${MATERIALS[options.material].label}. Probeer een kleinere schaal of een ander materiaal.`
      : `Er is nu niemand beschikbaar die ${MATERIALS[options.material].label} print. Probeer een ander materiaal.`}</p></div>`;
  }
  return html`${offers.map((o) => html`
    <article class="card offer">
      <div class="offer-head">
        ${avatar(o.name)}
        <div class="offer-who">
          <a href="/aanbieders/${o.providerId}"><strong>${o.name}</strong></a>
          <div class="meta">${rating(o.rating, o.reviewCount)} · ${o.city}${o.distanceKm !== null ? ` · ${o.distanceKm}\u00a0km` : ''}</div>
        </div>
        <div class="offer-price">${money(o.printCents)}</div>
      </div>
      ${o.tags?.length ? html`<div class="offer-tags">${o.tags.map((t) => html`<span class="tag tag-${t}">${TAGS[t]}</span>`)}</div>` : ''}
      <ul class="facts">
        <li>${icon('clock')} Klaar in ± ${o.leadDays} ${o.leadDays === 1 ? 'werkdag' : 'werkdagen'}${o.queue ? ` · ${o.queue} in de wachtrij` : ''}</li>
        <li>${icon('truck')} ${[o.pickup ? 'Ophalen' : '', o.shipping ? `Verzenden + ${money(o.shippingFeeCents)}` : ''].filter(Boolean).join(' · ')}</li>
        <li>${icon('printer')} ${o.printerName}</li>
      </ul>
      <button type="button" class="btn btn-primary btn-block" data-choose="${o.providerId}">Kies ${o.name}</button>
    </article>`)}`;
}
