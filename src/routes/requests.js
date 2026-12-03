import { Router, raw as rawBody } from 'express';
import { get } from '../db.js';
import { config } from '../config.js';
import { html, money, number, dateShort } from '../html.js';
import { layout, icon, avatar, rating, pageHead, citySelect, errorBox, emptyState, checked, selected } from '../views.js';
import { photoPicker, detailFields, photoStrip, briefBlock, open } from '../briefviews.js';
import { requireUser, rateLimit } from '../services/auth.js';
import { flash } from '../flash.js';
import { ValidationError } from '../services/quotes.js';
import { saveAttachment, attachmentFor, attachmentPath, attachmentsOf } from '../services/briefs.js';
import {
  createRequest, getRequestFor, openRequestsFor, offersOf, submitOffer, withdrawOffer, closeRequest, acceptOffer, MIN_OFFER_CENTS,
} from '../services/requests.js';
import { ensureConversation, addMessage } from '../services/chat.js';
import { getProvider, materialsOf } from '../services/providers.js';
import { MATERIALS, LIMITS, PACKAGES } from '../../shared/estimate.js';
import { packagePicker } from './orders.js';
import { modelPath } from './print.js';

export const router = Router();
router.use(['/aanvraag', '/aanvragen', '/bijlagen', '/api/bijlagen'], requireUser);

// ---------------------------------------------------------------- foto's

router.post('/api/bijlagen', rawBody({ type: () => true, limit: '8mb' }), async (req, res) => {
  if (!rateLimit(`foto:${req.user.id}`, 40, 60 * 60_000)) return res.status(429).json({ error: 'Je hebt veel foto\'s geüpload. Probeer het later opnieuw.' });
  try {
    res.status(201).json({ token: await saveAttachment(req.user.id, req.body) });
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    res.status(400).json({ error: err.message });
  }
});

router.get('/bijlagen/:token', (req, res, next) => {
  const att = attachmentFor(req.user, req.params.token);
  if (!att) return next();
  res.type(att.mime).set('Cache-Control', 'private, max-age=3600').sendFile(attachmentPath(att.token));
});

// ---------------------------------------------------------------- aanvraag plaatsen

function requestForm(req, res, { error = '', values = {} } = {}) {
  const model = values.model ? get('SELECT token, filename FROM models WHERE token = ?', String(values.model)) : null;
  const shipping = values.levering === 'shipping';
  const hasDetails = ['doel', 'past', 'belasting', 'afwerking', 'deadline', 'budget'].some((k) => values[k]) || Number(values.aantal ?? 1) > 1;

  const body = html`
    ${pageHead('Leg je idee voor', { back: '/nieuw', sub: 'Foto\'s en een korte uitleg zijn genoeg. Aanbieders in de buurt tekenen het en sturen je een prijs.' })}
    ${errorBox(error)}
    <form method="post" action="/aanvraag" class="form" id="request-form">
      ${model ? html`<input type="hidden" name="model" value="${model.token}"><p class="notice notice-ok">${icon('check')} ${model.filename} gaat mee met je aanvraag.</p>
        <label class="check rights"><input type="checkbox" name="rechten" value="1" required${checked(values.rechten === '1')}>
          <span>Ik mag dit model laten printen: het is mijn eigen ontwerp, of de licentie staat betaald printen door een ander toe.</span></label>` : ''}
      <section class="card idea-box">
        ${photoPicker('Foto\'s', 'Van het kapotte onderdeel, een schets, of de plek waar het komt. Leg er een liniaal naast voor de maat.')}
        <label>Wat wil je laten maken?
          <textarea name="omschrijving" rows="5" maxlength="2000" required minlength="10" placeholder="Bijv. het knopje van mijn vaatwasser is afgebroken. Het is 3 cm breed en zit op een asje van 6 mm.">${values.omschrijving ?? ''}</textarea></label>
      </section>

      <div class="row-2">
        <label>Jouw plaats${citySelect('plaats', values.plaats ?? req.user.city, { placeholder: 'Kies' })}</label>
        <fieldset><legend>Levering</legend>
          <div class="pills pills-tight">
            <label class="pill pill-plain"><input type="radio" name="levering" value="pickup" data-fee="0"${checked(!shipping)}><span><strong>Ophalen</strong></span></label>
            <label class="pill pill-plain"><input type="radio" name="levering" value="shipping" data-fee="0"${checked(shipping)}><span><strong>Verzenden</strong></span></label>
          </div>
        </fieldset>
      </div>
      ${packagePicker(values.pakket && Object.hasOwn(PACKAGES, values.pakket) ? values.pakket : 'klein', null, shipping)}
      <label id="address-field"${shipping ? '' : html` hidden`}>Verzendadres
        <textarea name="adres" rows="3" maxlength="300" autocomplete="street-address" placeholder="Naam, straat en huisnummer, postcode en plaats">${values.adres ?? ''}</textarea></label>

      <details class="advanced"${open(hasDetails)}>
        <summary>Meer details (optioneel)</summary>
        <div class="form">
          ${detailFields(values, { purpose: true })}
          <div class="row-2">
            <label>Aantal<input type="number" name="aantal" value="${values.aantal ?? 1}" min="1" max="${LIMITS.quantityMax}" inputmode="numeric"></label>
            <label>Budget (€)<input name="budget" value="${values.budget ?? ''}" inputmode="decimal" placeholder="Bijv. 25"></label>
          </div>
        </div>
      </details>

      <button class="btn btn-accent btn-large btn-block">Verstuur je idee</button>
      <p class="muted small center">Gratis en vrijblijvend. Je betaalt pas als je een offerte kiest.</p>
    </form>`;
  res.send(layout(req, { title: 'Leg je idee voor', body, active: 'print' }));
}

router.get('/aanvraag', (req, res) => requestForm(req, res, { values: { model: req.query.model } }));

router.post('/aanvraag', (req, res) => {
  try {
    const id = createRequest(req.user, req.body);
    flash(res, 'Je aanvraag staat erin. Je krijgt een bericht bij elke offerte.');
    res.redirect(303, `/aanvragen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    requestForm(req, res.status(400), { error: err.message, values: req.body });
  }
});

// ---------------------------------------------------------------- overzicht voor aanbieders

router.get('/aanvragen', (req, res) => {
  if (!req.user.provider_id) return res.redirect('/bestellingen');
  const provider = getProvider(req.user.provider_id);
  const requests = openRequestsFor(provider);
  const body = html`
    ${pageHead('Aanvragen', { back: '/aanbieder', sub: 'Klanten die een prijs willen. Doe een offerte als het iets voor je is.' })}
    ${requests.length
      ? html`<div class="stack">${requests.map((r) => html`
          <a class="card order-card" href="/aanvragen/${r.id}">
            <div class="row-between"><strong>${r.title}</strong>${r.myOffer?.status === 'open' ? html`<span class="badge badge-info">Offerte ${money(r.myOffer.price_cents)}</span>` : html`<span class="badge badge-warn">Nieuw</span>`}</div>
            <div class="meta">${r.city}${r.distanceKm != null ? ` · ${r.distanceKm} km` : ''} · ${r.delivery === 'pickup' ? 'ophalen' : 'verzenden'} · ${dateShort(r.created_at)}${r.filename ? ' · met 3D-bestand' : ''}</div>
          </a>`)}</div>`
      : emptyState('Er zijn nu geen open aanvragen.')}`;
  res.send(layout(req, { title: 'Aanvragen', body, active: 'orders' }));
});

// ---------------------------------------------------------------- één aanvraag

/** Voor een aanbieder na sluiting: is zijn offerte gekozen of niet? */
function offerOutcome(r) {
  const mine = r.myOffer;
  if (mine?.status === 'accepted') {
    const order = get(`SELECT id FROM orders WHERE request_id = ? AND provider_id = ? AND paid_at IS NOT NULL ORDER BY id DESC`, r.id, mine.provider_id);
    return html`<div class="notice notice-ok">Je offerte is gekozen.${order ? html` <a class="link" href="/bestellingen/${order.id}">Naar de opdracht</a>` : ''}</div>`;
  }
  const text = mine?.status === 'withdrawn' ? 'Je hebt je offerte ingetrokken.' : r.status === 'accepted' ? 'De klant koos een andere offerte.' : 'De klant heeft deze aanvraag gesloten.';
  return html`<div class="notice notice-info">${text}${mine ? ` Jouw offerte was ${money(mine.price_cents)}.` : ''}</div>`;
}

function requestPage(req, res, r, { error = '', values = {} } = {}) {
  // Na sluiting ziet een aanbieder die niet gekozen is de foto's van de klant niet meer.
  const photos = r.role === 'customer' || r.status === 'open' ? attachmentsOf({ requestId: r.id }) : [];
  const customer = r.role === 'customer';
  const offers = customer ? offersOf(r) : [];

  const summary = html`<section class="card">
    ${briefBlock({ purpose: r.purpose, brief: r.brief, text: r.description, photos })}
    <ul class="facts brief-facts">
      <li>${icon('pin')} ${r.delivery === 'pickup' ? `Ophalen · klant woont in ${r.city}` : `Verzenden naar ${r.city}`}</li>
      ${r.quantity > 1 ? html`<li>${icon('cube')} ${r.quantity} stuks</li>` : ''}
      ${r.budget_cents ? html`<li>${icon('bolt')} Budget ${money(r.budget_cents)}</li>` : ''}
      ${r.filename ? html`<li>${icon('download')} <a class="link" href="/aanvragen/${r.id}/bestand">${r.filename}</a>${r.size_x ? ` · ${[r.size_x, r.size_y, r.size_z].map((d) => number(d)).join(' × ')} mm` : ''}</li>` : html`<li>${icon('cube')} Geen 3D-bestand: tekenen hoort erbij</li>`}
    </ul>
  </section>`;

  let main;
  if (customer) {
    main = html`
      ${r.status === 'open' ? '' : html`<div class="notice notice-ok">${r.status === 'accepted' ? 'Je hebt een offerte gekozen.' : 'Deze aanvraag is gesloten.'}</div>`}
      <section>
        <h2>${offers.length ? `${offers.length} ${offers.length === 1 ? 'offerte' : 'offertes'}` : 'Nog geen offertes'}</h2>
        ${offers.length ? '' : html`<p class="muted">Printers in de buurt zien je aanvraag nu. Je krijgt een bericht zodra er een offerte binnenkomt.</p>`}
        ${errorBox(error)}
        <div class="stack">${offers.map((f) => html`
          <article class="card offer">
            <div class="offer-head">
              ${avatar(f.provider_name)}
              <div class="offer-who">
                <a href="/aanbieders/${f.provider_id}"><strong>${f.provider_name}</strong></a>
                <div class="meta">${rating(f.rating, f.review_count)} · ${f.provider_city}${f.distanceKm != null ? ` · ${f.distanceKm} km` : ''}</div>
              </div>
              <div class="offer-side">
                <div class="offer-price">${money(f.price_cents + (r.delivery === 'shipping' ? PACKAGES[f.package || 'klein'].cents : 0))}</div>
                ${r.budget_cents && f.price_cents > r.budget_cents ? html`<span class="tag tag-over">Boven je budget</span>` : ''}
              </div>
            </div>
            <p class="quote">“${f.message}”</p>
            <div class="offer-foot">
              <p class="meta">${r.model_id ? '' : 'Inclusief tekenen · '}Klaar in ± ${f.lead_days} ${f.lead_days === 1 ? 'werkdag' : 'werkdagen'} · ${MATERIALS[f.material].label}${f.color ? `, ${f.color}` : ''}<br>${r.delivery === 'shipping' ? `Incl. ${money(PACKAGES[f.package || 'klein'].cents)} verzenden (${PACKAGES[f.package || 'klein'].label.toLowerCase()})` : 'Ophalen'}</p>
              ${r.status === 'open'
                ? html`<form method="post" action="/aanvragen/${r.id}/kies"><input type="hidden" name="offerte" value="${f.id}"><button class="btn btn-primary" aria-label="Kies ${f.provider_name}">Kies</button></form>`
                : f.status === 'accepted' ? html`<span class="badge badge-ok">Gekozen</span>` : ''}
            </div>
          </article>`)}</div>
      </section>
      <section><h2>Wat je vroeg</h2>${summary}</section>
      ${r.status === 'open' ? html`<form method="post" action="/aanvragen/${r.id}/sluiten"><button class="btn btn-link" data-confirm="Deze aanvraag sluiten? Offertes vervallen.">Aanvraag sluiten</button></form>` : ''}`;
  } else {
    const mine = r.myOffer;
    const own = materialsOf(req.user.provider_id).map((m) => m.material);
    const v = { prijs: mine ? (mine.price_cents / 100).toFixed(2).replace('.', ',') : '', levertijd: mine?.lead_days ?? '', materiaal: mine?.material ?? own[0] ?? 'PLA', kleur: mine?.color ?? '', bericht: mine?.message ?? '', ...values };
    main = html`
      ${r.status !== 'open' ? offerOutcome(r) : ''}
      ${summary}
      ${r.status === 'open' ? html`<form method="post" action="/aanvragen/${r.id}/vraag"><button class="btn btn-block">${icon('chat')} Stel de klant een vraag</button></form>` : ''}
      ${r.status === 'open'
        ? html`<section>
            <h2>${mine?.status === 'open' ? 'Je offerte' : 'Doe een offerte'}</h2>
            ${errorBox(error)}
            <form method="post" action="/aanvragen/${r.id}/offerte" class="form card">
              <div class="row-2">
                <label>Prijs (€)<input name="prijs" value="${v.prijs}" required inputmode="decimal" placeholder="Bijv. 24,50" data-net="${config.platformFeePct}"></label>
                <label>Klaar in (werkdagen)<input type="number" name="levertijd" value="${v.levertijd}" required min="1" max="60" inputmode="numeric"></label>
              </div>
              <div class="row-2">
                <label>Materiaal<select name="materiaal">${Object.entries(MATERIALS).map(([key, m]) => html`<option value="${key}"${selected(key === v.materiaal)}>${m.label}</option>`)}</select></label>
                <label>Kleur<input name="kleur" value="${v.kleur}" maxlength="40" placeholder="Bijv. zwart"></label>
              </div>
              <label>Wat doe je voor deze prijs?
                <textarea name="bericht" rows="3" maxlength="1000" required minlength="10" placeholder="Bijv. ik teken het onderdeel na van je foto en print het in PETG.">${v.bericht}</textarea></label>
              ${r.delivery === 'shipping' ? packagePicker(mine?.package || r.package || 'klein', null) : ''}
              <p class="net" data-net-out aria-live="polite"></p>
              <p class="hint">Je prijs is voor ${r.model_id ? 'het printen' : 'tekenen en printen'}${r.budget_cents ? html`; de klant heeft een budget van <strong>${money(r.budget_cents)}</strong>` : ''}. ${r.delivery === 'shipping' ? `Verzenden betaalt de klant er los bij; ${config.siteName} regelt het label. ` : ''}Minimaal ${money(MIN_OFFER_CENTS)}; er gaat ${config.platformFeePct}% commissie af.</p>
              <button class="btn btn-primary">${mine?.status === 'open' ? 'Offerte bijwerken' : 'Offerte sturen'}</button>
            </form>
            ${mine?.status === 'open' ? html`<form method="post" action="/aanvragen/${r.id}/offerte/intrekken"><button class="btn btn-link">Offerte intrekken</button></form>` : ''}
          </section>`
        : ''}`;
  }

  const body = html`${pageHead(customer ? 'Je aanvraag' : 'Aanvraag', { back: customer ? '/bestellingen?rol=klant' : '/aanvragen', sub: `Geplaatst op ${dateShort(r.created_at)}` })}${main}`;
  res.send(layout(req, { title: r.title, body, active: 'orders' }));
}

router.get('/aanvragen/:id', (req, res, next) => {
  const request = getRequestFor(req.user, Number(req.params.id));
  if (!request) return next();
  requestPage(req, res, request);
});

router.get('/aanvragen/:id/bestand', (req, res, next) => {
  const request = getRequestFor(req.user, Number(req.params.id));
  const model = request?.model_id && get('SELECT token, format, filename FROM models WHERE id = ?', request.model_id);
  if (!model) return next();
  res.set('Cache-Control', 'private, no-store');
  res.download(modelPath(model), model.filename);
});

/** Voert een actie op een aanvraag uit; bij een fout tonen we de pagina opnieuw met de melding. */
const action = (handler) => (req, res, next) => {
  const id = Number(req.params.id);
  try {
    res.redirect(303, handler(req, id) || `/aanvragen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    const request = getRequestFor(req.user, id);
    if (!request) return next();
    requestPage(req, res.status(400), request, { error: err.message, values: req.body });
  }
};

router.post('/aanvragen/:id/offerte', action((req, id) => {
  submitOffer(req.user, id, req.body);
  flash(req.res, 'Je offerte is verstuurd.');
}));
router.post('/aanvragen/:id/offerte/intrekken', action((req, id) => withdrawOffer(req.user, id)));
router.post('/aanvragen/:id/kies', action((req, id) => acceptOffer(req.user, id, req.body.offerte).checkoutUrl));
router.post('/aanvragen/:id/sluiten', action((req, id) => {
  closeRequest(req.user, id);
  return '/bestellingen?rol=klant';
}));

// Een aanbieder mag de klant van een open aanvraag aanschrijven: die vroeg er zelf om.
router.post('/aanvragen/:id/vraag', (req, res, next) => {
  const request = getRequestFor(req.user, Number(req.params.id));
  if (!request || request.role !== 'provider' || request.status !== 'open') return next();
  const conversation = ensureConversation(request.customer_id, req.user.provider_id);
  // Een regel in het gesprek, zodat klant en printer weten over welke aanvraag het gaat (en erheen kunnen).
  const last = get('SELECT request_id FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1', conversation);
  if (last?.request_id !== request.id) addMessage(conversation, null, `Vraag over de aanvraag “${request.title}”`, { requestId: request.id, actorId: req.user.id });
  res.redirect(303, `/berichten/${conversation}`);
});
