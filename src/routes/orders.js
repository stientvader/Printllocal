import { Router } from 'express';
import { get, all } from '../db.js';
import { config } from '../config.js';
import { html, raw, money, duration, weight, number, layer, dateShort } from '../html.js';
import { layout, icon, avatar, rating, stars, statusBadge, pageHead, errorBox, emptyState, checked } from '../views.js';
import { requireUser } from '../services/auth.js';
import { flash } from '../flash.js';
import { getOffers, parseOptions, optionsQuery, modelMetrics, ValidationError } from '../services/quotes.js';
import {
  createOrder, payOrder, getOrderFor, ordersAsCustomer, ordersAsProvider, allowedActions, performAction,
  addReview, reviewForOrder, orderEvents, releaseText, openDispute, openProposal, proposalChoices, createProposal, answerProposal, withdrawProposal,
} from '../services/orders.js';
import { paymentByReference, openPayment } from '../services/payments.js';
import { MATERIALS, QUALITIES, INFILLS, PURPOSES, PACKAGES, PACKAGE_ORDER, packageFits } from '../../shared/estimate.js';
import { modelPath } from './print.js';
import { photoPicker, detailFields, photoStrip, briefBlock, open } from '../briefviews.js';
import { attachmentsOf } from '../services/briefs.js';
import { requestsOfCustomer } from '../services/requests.js';
import { canOpenDispute, STATEMENT_HOURS, DECISIONS } from '../services/disputes.js';
import { recordSlicer, sampleFor } from '../services/calibration.js';

export const router = Router();
router.use(['/bestellen', '/betalen', '/bestellingen'], requireUser);

const infillLabel = (value) => INFILLS.find((i) => i.value === value)?.label ?? `${value}%`;

/**
 * @param simple klantweergave: wie een doel koos, krijgt geen kwaliteit en vulling te zien.
 */
function specs({ material, color, quality, infill, scalePct, quantity, purpose }, simple = false) {
  const resin = MATERIALS[material].tech === 'RESIN' || (simple && !!PURPOSES[purpose]);
  return [
    PURPOSES[purpose] ? ['Waar het voor is', PURPOSES[purpose].label] : null,
    ['Materiaal', MATERIALS[material].label + (color ? `, ${color}` : '')],
    resin ? null : ['Kwaliteit', `${QUALITIES[quality].label} (${layer(QUALITIES[quality].layer)})`],
    resin ? null : ['Stevigheid', `${infillLabel(infill)} (${infill}%)`],
    scalePct !== 100 ? ['Schaal', `${scalePct}%`] : null,
    ['Aantal', `${quantity}×`],
  ].filter(Boolean);
}

const specList = (rows) => html`<dl class="spec">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

// ---------------------------------------------------------------- afrekenen

/**
 * Pakketmaat kiezen zoals bij Vinted. Met een 3D-bestand weten we de kleinste maat die past;
 * kleiner kan niet, groter mag (bijv. voor extra bescherming).
 */
export function packagePicker(chosen, needed, visible = true) {
  return html`<fieldset id="package-field"${visible ? '' : raw(' hidden')}>
    <legend>Pakketmaat</legend>
    <div class="pills pills-1">${PACKAGE_ORDER.map((key) => {
      const p = PACKAGES[key];
      const ok = !needed || packageFits(key, needed);
      return html`<label class="pill${ok ? '' : ' is-off'}"><input type="radio" name="pakket" value="${key}" data-fee="${p.cents}"${checked(key === chosen)}${ok ? '' : raw(' disabled')}>
        <span><strong>${p.label} · ${money(p.cents)}</strong><small>${ok ? p.hint : 'Je print is hier te groot voor.'}</small></span></label>`;
    })}</div>
  </fieldset>`;
}

function loadCheckout(src) {
  const model = get('SELECT * FROM models WHERE token = ?', String(src.model || ''));
  if (!model) throw new ValidationError('Dit model is niet (meer) beschikbaar. Upload het opnieuw.');
  const options = parseOptions(src);
  const quote = getOffers(modelMetrics(model), options, { providerId: Number(src.aanbieder) });
  const offer = quote.offers[0];
  if (!offer) throw new ValidationError('Deze aanbieder kan dit model op dit moment niet printen. Kies een andere aanbieder.');
  return { model, options, quote, offer };
}

function checkoutPage(req, res, ctx, { error = '', values = {} } = {}) {
  const { model, options, quote, offer } = ctx;
  const wanted = values.levering === 'shipping' ? offer.shipping && 'shipping' : values.levering === 'pickup' ? offer.pickup && 'pickup' : '';
  const delivery = wanted || (offer.pickup ? 'pickup' : 'shipping');
  const pkg = Object.hasOwn(PACKAGES, String(values.pakket)) && packageFits(String(values.pakket), offer.package) ? String(values.pakket) : offer.package;
  const shippingCents = delivery === 'shipping' && pkg ? PACKAGES[pkg].cents : 0;
  const backUrl = `/nieuw?model=${model.token}&${optionsQuery(options)}&levering=${delivery}`;

  const body = html`
    ${pageHead('Afrekenen', { back: backUrl })}
    ${errorBox(error)}

    <section class="card">
      <div class="row-between"><strong>${model.filename}</strong><a class="link" href="${backUrl}">Wijzig</a></div>
      <div class="meta">${quote.estimate.size.map((d) => number(d)).join(' × ')} mm</div>
      ${specList(specs(options, true))}
    </section>

    <section class="card offer-head">
      ${avatar(offer.name)}
      <div class="offer-who">
        <a href="/aanbieders/${offer.providerId}"><strong>${offer.name}</strong></a>
        <div class="meta">${rating(offer.rating, offer.reviewCount)} · ${offer.city} · ± ${offer.leadDays} werkdagen</div>
      </div>
    </section>

    <form method="post" action="/bestellen" class="form" id="checkout">
      <input type="hidden" name="model" value="${model.token}">
      <input type="hidden" name="aanbieder" value="${offer.providerId}">
      <input type="hidden" name="materiaal" value="${options.material}">
      <input type="hidden" name="kwaliteit" value="${options.quality}">
      <input type="hidden" name="vulling" value="${options.infill}">
      <input type="hidden" name="schaal" value="${options.scalePct}">
      <input type="hidden" name="aantal" value="${options.quantity}">
      <input type="hidden" name="doel" value="${options.purpose}">

      ${offer.colors.length
        ? html`<fieldset>
            <legend>Kleur</legend>
            <div class="pills pills-3">${offer.colors.map((c) => html`<label class="pill pill-plain"><input type="radio" name="kleur" value="${c}" required${checked(c === values.kleur || offer.colors.length === 1)}><span><strong>${c}</strong></span></label>`)}</div>
          </fieldset>`
        : ''}

      <fieldset>
        <legend>Levering</legend>
        <div class="pills pills-1">
          ${offer.pickup
            ? html`<label class="pill"><input type="radio" name="levering" value="pickup" data-fee="0"${checked(delivery === 'pickup')}>
                <span><strong>Ophalen in ${offer.city}</strong><small>Gratis · je spreekt een moment af via berichten</small></span></label>`
            : ''}
          ${offer.shipping
            ? html`<label class="pill"><input type="radio" name="levering" value="shipping" data-fee="${PACKAGES[pkg].cents}"${checked(delivery === 'shipping')}>
                <span><strong>Verzenden</strong><small>Vanaf ${money(PACKAGES[offer.package].cents)} · Printllocal regelt het label</small></span></label>`
            : ''}
        </div>
      </fieldset>

      ${offer.shipping ? packagePicker(pkg, offer.package, delivery === 'shipping') : ''}
      <label id="address-field"${delivery === 'shipping' ? '' : raw(' hidden')}>Verzendadres
        <textarea name="adres" rows="3" maxlength="300" autocomplete="street-address" placeholder="Naam, straat en huisnummer, postcode en plaats">${values.adres ?? ''}</textarea></label>

      <details class="advanced"${open(['opmerking', 'past', 'belasting', 'afwerking', 'deadline'].some((k) => values[k]))}>
        <summary>Meer vertellen (optioneel)</summary>
        <div class="form">
          <label>Opmerking
            <textarea name="opmerking" rows="2" maxlength="1000" placeholder="Iets wat ${offer.name} moet weten?">${values.opmerking ?? ''}</textarea></label>
          ${photoPicker('Foto\'s', 'Bijvoorbeeld van de plek waar het komt.')}
          ${detailFields(values)}
        </div>
      </details>

      <section class="card">
        <dl class="price" id="price" data-print="${offer.printCents}">
          <div><dt>Print</dt><dd>${money(offer.printCents)}</dd></div>
          <div><dt id="price-delivery">${delivery === 'shipping' ? 'Verzenden' : 'Ophalen'}</dt><dd id="price-shipping">${shippingCents ? money(shippingCents) : 'gratis'}</dd></div>
          <div class="price-total"><dt>Totaal</dt><dd id="price-total">${money(offer.printCents + shippingCents)}</dd></div>
        </dl>
      </section>

      <label class="check rights"><input type="checkbox" name="rechten" value="1" required${checked(values.rechten === '1')}>
        <span>Ik mag dit model laten printen: het is mijn eigen ontwerp, of de licentie staat betaald printen door een ander toe.</span></label>
      <details class="hint-details"><summary>Wat betekent dit?</summary>
        <p class="hint">Op sites als MakerWorld, Printables en Thingiverse staat bij elk model een licentie. Staat er "NC" of "niet commercieel", dan mag het alleen voor eigen gebruik geprint worden, niet tegen betaling door iemand anders. Twijfel je? Kies een model met een licentie zonder "NC", of vraag de maker om toestemming.</p>
      </details>

      <button class="btn btn-accent btn-large btn-block">Naar betalen</button>
      <p class="muted small center">${icon('shield')} Je betaling staat vast tot je de print hebt.</p>
    </form>`;
  res.send(layout(req, { title: 'Afrekenen', body, active: 'print' }));
}

router.get('/bestellen', (req, res) => {
  try {
    checkoutPage(req, res, loadCheckout(req.query), { values: { levering: String(req.query.levering || '') } });
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    flash(res, err.message, 'error');
    res.redirect('/nieuw');
  }
});

router.post('/bestellen', (req, res) => {
  const b = req.body;
  let ctx;
  try {
    ctx = loadCheckout(b);
    const order = createOrder(req.user, {
      token: b.model, providerId: ctx.offer.providerId, options: ctx.options,
      color: b.kleur, delivery: b.levering, address: b.adres, note: b.opmerking, details: b, photos: b.foto, rights: b.rechten === '1', pkg: b.pakket,
    });
    res.redirect(303, order.checkoutUrl);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    if (ctx) return checkoutPage(req, res.status(400), ctx, { error: err.message, values: b });
    flash(res, err.message, 'error');
    res.redirect(303, '/nieuw');
  }
});

// ---------------------------------------------------------------- betalen (demo)

function paymentFor(req) {
  const payment = paymentByReference(String(req.params.ref));
  const order = payment && getOrderFor(req.user, payment.order_id);
  return order?.role === 'customer' ? { payment, order } : null;
}

router.get('/betalen/:ref', (req, res, next) => {
  const found = paymentFor(req);
  if (!found) return next();
  const { payment, order } = found;
  // Open staat óf de eerste betaling, óf een bijbetaling voor een materiaalvoorstel.
  const payable = payment.proposal_id ? order.status === 'paid' : order.status === 'awaiting_payment';
  if (payment.status !== 'open' || !payable) return res.redirect(`/bestellingen/${order.id}`);

  const body = html`
    <div class="auth">
      <div class="notice notice-warn"><strong>Demo-betaalpagina.</strong> Hier komt de betaalpagina van de betaalprovider (iDEAL, creditcard). Er wordt nu geen geld afgeschreven.</div>
      <section class="card pay-card">
        <div class="muted">Te betalen</div>
        <div class="pay-amount">${money(payment.amount_cents)}</div>
        <div class="meta">${payment.proposal_id ? 'Bijbetaling voor ander materiaal · ' : ''}Bestelling #${order.id} · ${order.filename} · ${order.provider_name}</div>
      </section>
      <form method="post" action="/betalen/${payment.reference}" class="form">
        <fieldset>
          <legend>Betaalmethode</legend>
          <div class="pills pills-1">
            <label class="pill"><input type="radio" name="methode" value="ideal" checked><span><strong>iDEAL</strong><small>Demo</small></span></label>
            <label class="pill"><input type="radio" name="methode" value="creditcard"><span><strong>Creditcard</strong><small>Demo</small></span></label>
          </div>
        </fieldset>
        <button class="btn btn-accent btn-large btn-block">Betaal ${money(payment.amount_cents)}</button>
        <p class="center"><a class="link" href="/bestellingen/${order.id}">Terug naar bestelling</a></p>
      </form>
    </div>`;
  res.send(layout(req, { title: 'Betalen', body, active: 'orders' }));
});

router.post('/betalen/:ref', (req, res, next) => {
  const found = paymentFor(req);
  if (!found) return next();
  const method = req.body.methode === 'creditcard' ? 'creditcard' : 'ideal';
  payOrder(found.payment.reference, method);
  const order = getOrderFor(req.user, found.order.id);
  if (found.payment.proposal_id) {
    if (order.status === 'printing') flash(res, 'Bijbetaling geslaagd.');
  } else if (order.status === 'paid' || order.status === 'printing') {
    flash(res, 'Betaling geslaagd.');
  }
  res.redirect(303, `/bestellingen/${order.id}`);
});

// ---------------------------------------------------------------- overzicht

const orderCard = (o, asProvider) => html`
  <a class="card order-card" href="/bestellingen/${o.id}">
    <div class="row-between"><strong>${o.filename}</strong>${statusBadge(o, asProvider ? 'provider' : 'customer')}</div>
    <div class="row-between"><span class="meta">${asProvider ? o.customer_name : o.provider_name} · ${dateShort(o.created_at)}${asProvider ? ` · ${MATERIALS[o.material].label}` : ''}</span><strong>${money(asProvider ? o.payout_cents : o.total_cents)}</strong></div>
  </a>`;

router.get('/bestellingen', (req, res) => {
  // Aanbieders zien standaard hun opdrachten; hun eigen aankopen staan onder ?rol=klant.
  const isProvider = !!req.user.provider_id;
  const showProvider = isProvider && req.query.rol !== 'klant';
  const orders = showProvider ? ordersAsProvider(req.user.provider_id) : ordersAsCustomer(req.user.id);
  const requests = showProvider ? [] : requestsOfCustomer(req.user.id);

  const body = html`
    ${pageHead(showProvider ? 'Opdrachten' : 'Bestellingen')}
    ${isProvider
      ? html`<div class="segmented">
          <a href="/bestellingen?rol=aanbieder"${showProvider ? raw(' aria-current="page"') : ''}>Opdrachten</a>
          <a href="/bestellingen?rol=klant"${showProvider ? '' : raw(' aria-current="page"')}>Mijn bestellingen</a>
        </div>`
      : ''}
    ${requests.length
      ? html`<div class="stack">${requests.map((r) => html`
          <a class="card order-card" href="/aanvragen/${r.id}">
            <div class="row-between"><strong>${r.title}</strong><span class="badge badge-${r.offer_count ? 'warn' : 'info'}">${r.offer_count ? `${r.offer_count} ${r.offer_count === 1 ? 'offerte' : 'offertes'}` : 'Wacht op offertes'}</span></div>
            <div class="meta">Aanvraag · ${dateShort(r.created_at)}</div>
          </a>`)}</div>`
      : ''}
    ${orders.length
      ? html`<div class="stack">${orders.map((o) => orderCard(o, showProvider))}</div>`
      : requests.length ? '' : showProvider
        ? emptyState('Nog geen opdrachten.', '/aanbieder/profiel', 'Bekijk mijn aanbod')
        : emptyState('Nog niets besteld.', '/nieuw', 'Laat iets printen')}`;
  res.send(layout(req, { title: showProvider ? 'Opdrachten' : 'Bestellingen', body, active: isProvider && !showProvider ? 'account' : 'orders' }));
});

// ---------------------------------------------------------------- detail

/** Compacte voortgang in vier stappen, in de volgorde waarin ze gebeuren. */
function timeline(o) {
  if (o.status === 'cancelled' || o.status === 'awaiting_payment') return '';
  const steps = [
    ['Betaald', o.paid_at],
    [o.status === 'printing' && o.problem_at ? 'Probleem gemeld' : 'Wordt geprint', o.accepted_at],
    [o.delivery === 'pickup' ? 'Ligt klaar' : 'Verzonden', o.shipped_at],
    ['Ontvangen', o.completed_at],
  ];
  // Een stap telt als gehaald als een latere stap gehaald is. Na een probleemmelding wordt de
  // verzenddatum gewist (de printer kan opnieuw versturen); bij afronding mag dat geen gat geven.
  const reached = steps.map(([, at]) => !!at);
  for (let i = reached.length - 2; i >= 0; i--) reached[i] ||= reached[i + 1];
  return html`<ol class="stepper">${steps.map(([label], i) => {
    const state = !reached[i] ? 'todo' : i + 1 < steps.length && !reached[i + 1] ? 'current' : 'done';
    return html`<li class="is-${state}"><span class="bar"></span>${label}</li>`;
  })}</ol>`;
}

const actionButton = (o, action, label, cls = 'btn-primary', confirm = '') => html`
  <form method="post" action="/bestellingen/${o.id}/actie">
    <input type="hidden" name="actie" value="${action}">
    <button class="btn ${cls} btn-block"${confirm ? html` data-confirm="${confirm}"` : ''}>${label}</button>
  </form>`;

/** Eén kaart: wat er nu gebeurt en wat de kijker kan doen. */
function nextStep(o, review) {
  const can = allowedActions(o);
  const cust = o.role === 'customer';
  const pay = cust && o.status === 'awaiting_payment' ? openPayment(o.id) : null;
  // Bij een openstaand voorstel is de voorstelkaart de volgende stap; na een beoordeling is er niets meer te doen.
  if (o.status === 'paid' && o.has_proposal) return '';
  if (o.role === 'admin') {
    return html`<div class="notice notice-info">Je bekijkt deze bestelling als beheerder. Je kunt hier niets veranderen; beslis in het geschil.</div>`;
  }

  const text = {
    awaiting_payment: 'Nog niet betaald. De aanbieder ziet je bestelling pas daarna.',
    paid: cust
      ? `${o.provider_name} bekijkt nu je bestand. Bij een ja is je print over ± ${o.provider_lead_days} werkdagen klaar, bij een nee krijg je je geld terug.`
      : 'Nieuwe opdracht. Controleer het bestand voordat je accepteert.',
    printing: cust
      ? o.problem_at ? `Je hebt een probleem gemeld. ${o.provider_name} lost het op en levert opnieuw op. Je betaling blijft vaststaan tot het klopt.` : `${o.provider_name} is je print aan het maken.`
      : o.problem_at ? 'De klant meldde een probleem (zie de berichten). Los het op en lever opnieuw op.' : 'Klaar? Lever op: steun verwijderd, geen draadjes, klaar voor gebruik.',
    shipped: cust
      ? o.delivery === 'pickup'
        ? o.handed_over_at ? `Opgehaald. Klopt alles? Bevestig het hieronder; anders gaat de betaling ${releaseText(o)} vanzelf naar ${o.provider_name}.` : `Je print ligt klaar in ${o.provider_city}. Spreek via berichten af wanneer je hem ophaalt.`
        : html`Je print is onderweg${o.tracking_code ? html` · track & trace <strong>${o.tracking_code}</strong>` : ''}. Zonder reactie gaat de betaling ${releaseText(o)} vanzelf naar ${o.provider_name}.`
      : o.delivery === 'pickup' && !o.handed_over_at
        ? `Meld hieronder wanneer ${o.customer_name} de print heeft opgehaald. ${RELEASE_TEXT_PICKUP}`
        : `Na de bevestiging van ${o.customer_name} krijg je ${money(o.payout_cents)}, of anders automatisch ${releaseText(o)}.`,
    completed: cust
      ? `Afgerond${autoCompleted(o) ? ', omdat er geen reactie kwam' : ''}. ${o.provider_name} is betaald.`
      : `Afgerond. ${money(o.payout_cents)} is aan je uitbetaald.`,
    cancelled: o.paid_at
      ? `Geannuleerd. ${money(o.total_cents)} is teruggestort; meestal staat het binnen een paar werkdagen op je rekening.`
      : 'Geannuleerd.',
  }[o.status];

  const problemPhotos = !cust && o.status === 'printing' ? attachmentsOf({ orderId: o.id }, 'problem') : [];

  return html`<section class="card next-step">
    <p>${text}</p>
    ${photoStrip(problemPhotos)}
    ${pay ? html`<a class="btn btn-accent btn-block" href="/betalen/${pay.reference}">Betalen · ${money(o.total_cents)}</a>` : ''}
    ${can.includes('accept')
      ? html`<form method="post" action="/bestellingen/${o.id}/actie" class="form">
          <input type="hidden" name="actie" value="accept">
          ${o.model_token && !o.request_id ? slicerFields(o) : ''}
          <button class="btn btn-primary btn-block">Accepteren</button>
        </form>`
      : ''}
    ${can.includes('decline')
      ? html`<details class="advanced"><summary>Afwijzen</summary>
          <form method="post" action="/bestellingen/${o.id}/actie" class="form">
            <input type="hidden" name="actie" value="decline">
            <label>Reden voor ${o.customer_name} <span class="muted">(optioneel)</span>
              <input name="reden" maxlength="500" placeholder="Bijv. ik heb deze week geen tijd"></label>
            <button class="btn btn-block" data-confirm="Deze opdracht afwijzen? De klant krijgt het bedrag terug.">Afwijzen, klant krijgt geld terug</button>
          </form>
        </details>`
      : ''}
    ${can.includes('ship')
      ? html`<form method="post" action="/bestellingen/${o.id}/actie" class="form">
          <input type="hidden" name="actie" value="ship">
          ${photoPicker('Foto van de print', 'De klant ziet wat er komt, en jij hebt bewijs als er iets misgaat.')}
          ${o.delivery === 'shipping' ? html`<label>Track & trace-code<input name="tracking" required minlength="6" maxlength="40" autocomplete="off" placeholder="Bijv. 3SABCD1234567"></label>` : ''}
          <label>Bericht <span class="muted">(optioneel)</span>
            <input name="toelichting" maxlength="1000" placeholder="${o.delivery === 'pickup' ? 'Bijv. vanavond na zessen ben ik thuis' : 'Bijv. het pakje komt morgen'}"></label>
          <button class="btn btn-primary btn-block">${o.delivery === 'pickup' ? 'Ligt klaar om op te halen' : 'Is verzonden'}</button>
        </form>`
      : ''}
    ${can.includes('handover') ? actionButton(o, 'handover', 'Is opgehaald') : ''}
    ${!cust && o.status === 'printing' && o.model_token && !o.request_id && !sampleFor(o.id)
      ? html`<details class="advanced"><summary>Slicerwaarden doorgeven</summary>
          <form method="post" action="/bestellingen/${o.id}/slicer" class="form">${slicerFields(o)}<button class="btn btn-block">Doorgeven</button></form>
        </details>`
      : ''}
    ${can.includes('complete') ? html`${photoStrip(attachmentsOf({ orderId: o.id }, 'delivery'))}${actionButton(o, 'complete', 'Ik heb mijn print en het klopt', 'btn-accent', `Hiermee krijgt ${o.provider_name} je betaling. Doorgaan?`)}` : ''}
    ${can.includes('problem')
      ? html`<details class="advanced">
          <summary>Er klopt iets niet</summary>
          <form method="post" action="/bestellingen/${o.id}/actie" class="form">
            <input type="hidden" name="actie" value="problem">
            <label>Wat is er aan de hand?
              <textarea name="reden" rows="2" maxlength="500" required minlength="10" placeholder="Bijv. het gat is te klein, de as past er niet in."></textarea></label>
            ${photoPicker('Foto\'s')}
            <button class="btn btn-block">Meld het aan ${o.provider_name}</button>
            <p class="hint">Je betaling blijft vaststaan tot het is opgelost.</p>
          </form>
        </details>`
      : ''}
    ${cust && o.status === 'cancelled' ? html`<a class="btn btn-primary btn-block" href="${otherPrinterUrl(o)}">Kies een andere printer</a>` : ''}
    ${disputeBlock(o)}
  </section>`;
}

/** Terug naar de prijzen met hetzelfde model en dezelfde keuzes, of een nieuwe aanvraag. */
const otherPrinterUrl = (o) =>
  o.model_token && !o.request_id
    ? `/nieuw?${new URLSearchParams({ model: o.model_token, doel: o.purpose || '', materiaal: o.material, kwaliteit: o.quality, vulling: o.infill, schaal: o.scale_pct, aantal: o.quantity })}`
    : '/aanvraag';

const autoCompleted = (o) => !!get(`SELECT 1 FROM messages WHERE order_id = ? AND sender_id IS NULL AND body LIKE '%geen reactie binnen%'`, o.id);

/** Na een geschil: wat er besloten is en wat dat voor het geld betekent. */
function decisionCard(o) {
  const d = get(`SELECT * FROM disputes WHERE order_id = ? AND status = 'resolved' ORDER BY id DESC`, o.id);
  if (!d) return '';
  const refund = d.refund_cents
    ? o.role === 'provider' ? `${o.customer_name} kreeg ${money(d.refund_cents)} terug.` : `Je krijgt ${money(d.refund_cents)} terug.`
    : '';
  return html`<section class="card decision">
    <h2>${config.siteName} heeft beslist</h2>
    <p><strong>${DECISIONS[d.decision]}.</strong> ${refund}</p>
    ${d.decision_note ? html`<p class="quote">“${d.decision_note}”</p>` : ''}
    <a class="link" href="/geschillen/${d.id}">Bekijk het geschil</a>
  </section>`;
}

const RELEASE_TEXT_PICKUP = 'Vanaf dan heeft de klant 48 uur om te reageren; daarna word je automatisch betaald.';

/** Velden voor wat de slicer van de aanbieder zegt; daarmee leert het prijsmodel. */
const slicerFields = (o) => html`
  <fieldset class="slicer">
    <legend>Wat zegt je slicer? <span class="muted">(optioneel, voor alle ${o.quantity} stuks)</span></legend>
    <div class="row-3">
      <label>Gram<input name="slicer_gram" inputmode="decimal" placeholder="${Math.round(o.weight_g)}"></label>
      <label>Uur<input name="slicer_uur" inputmode="numeric" placeholder="${Math.floor(o.print_minutes / 60)}"></label>
      <label>Min<input name="slicer_min" inputmode="numeric" placeholder="${o.print_minutes % 60}"></label>
    </div>
    <span class="hint">Hiermee worden de prijzen eerlijker: het model leert van elke opdracht.</span>
  </fieldset>`;

/** Geschil: lopend (link) of te openen (formulier met je eigen verhaal). */
function disputeBlock(o) {
  const open = openDispute(o.id);
  if (open) {
    return html`<a class="btn btn-block" href="/geschillen/${open.id}">${icon('chat')} Printllocal beslist: bekijk het geschil</a>`;
  }
  if (!canOpenDispute(o)) return '';
  return html`<details class="advanced">
    <summary>Komen jullie er niet uit? Laat Printllocal beslissen</summary>
    <form method="post" action="/bestellingen/${o.id}/geschil" class="form">
      <p class="hint">Jij en ${o.role === 'customer' ? o.provider_name : o.customer_name} doen allebei los van elkaar je verhaal, binnen ${STATEMENT_HOURS} uur. Daarna beslist Printllocal: opnieuw printen, (deels) geld terug of de klacht afwijzen. Tot dan staat de betaling vast.</p>
      <label>Jouw kant van het verhaal
        <textarea name="verhaal" rows="4" maxlength="2000" required minlength="20"></textarea></label>
      ${photoPicker('Foto\'s')}
      <button class="btn btn-block" data-confirm="Printllocal laten beslissen? Dit kun je niet terugdraaien.">Printllocal laten beslissen</button>
    </form>
  </details>`;
}

const cancelLink = (o) =>
  allowedActions(o).includes('cancel') ? actionButton(o, 'cancel', 'Bestelling annuleren', 'btn-link', 'Deze bestelling annuleren?') : '';

const materialLabel = (material, color) => MATERIALS[material].label + (color ? `, ${color}` : '');
const signed = (cents) => (cents === 0 ? 'zelfde prijs' : `${cents > 0 ? '+' : '−'} ${money(Math.abs(cents))}`);

/** Voorstel voor een ander materiaal: de klant beslist, de aanbieder wacht of trekt het in. */
function proposalSection(o, error) {
  if (o.status !== 'paid') return '';
  const proposal = openProposal(o.id);
  const diff = proposal ? proposal.total_cents - o.total_cents : 0;

  if (proposal && o.role === 'customer') {
    return html`<section class="card proposal" id="voorstel">
      <h2>${o.provider_name} stelt een ander materiaal voor</h2>
      <p class="proposal-swap"><span>${materialLabel(o.material, o.color)}</span> ${icon('arrow')} <strong>${materialLabel(proposal.material, proposal.color)}</strong></p>
      <p class="quote">“${proposal.note}”</p>
      <dl class="price">
        <div><dt>Je betaalde</dt><dd>${money(o.total_cents)}</dd></div>
        <div class="price-total"><dt>Nieuwe prijs</dt><dd>${money(proposal.total_cents)}</dd></div>
      </dl>
      ${errorBox(error)}
      <form method="post" action="/bestellingen/${o.id}/voorstel/antwoord" class="stack">
        <button class="btn btn-accent btn-block" name="antwoord" value="akkoord">${diff > 0 ? `Akkoord, ${money(diff)} bijbetalen` : diff < 0 ? `Akkoord, ik krijg ${money(-diff)} terug` : 'Akkoord'}</button>
        <button class="btn btn-block" name="antwoord" value="nee">Nee, houd het bij ${MATERIALS[o.material].label}</button>
      </form>
      <p class="hint">Twijfel je? Stuur eerst een bericht.</p>
    </section>`;
  }
  if (o.role !== 'provider') return '';
  if (proposal) {
    return html`<section class="card proposal" id="voorstel">
      <h2>Voorstel verstuurd</h2>
      <p>${materialLabel(proposal.material, proposal.color)} voor ${money(proposal.total_cents)} (${signed(diff)}). ${o.customer_name} moet nog reageren.</p>
      <form method="post" action="/bestellingen/${o.id}/voorstel/intrekken"><button class="btn btn-block">Voorstel intrekken</button></form>
      <div class="link-row">
        ${actionButton(o, 'accept', `Toch accepteren in ${MATERIALS[o.material].label}`, 'btn-link')}
        ${actionButton(o, 'decline', 'Afwijzen', 'btn-link', 'Deze opdracht afwijzen? De klant krijgt het bedrag terug.')}
      </div>
    </section>`;
  }
  const choices = proposalChoices(o);
  if (!choices.length) return '';
  return html`<details class="advanced" id="voorstel"${error ? html` open` : ''}>
    <summary>Ander materiaal voorstellen</summary>
    <form method="post" action="/bestellingen/${o.id}/voorstel" class="form">
      <p class="hint">${PURPOSES[o.purpose] ? `Klant koos: ${PURPOSES[o.purpose].label.toLowerCase()}. ` : ''}Er verandert pas iets na akkoord van de klant.</p>
      ${errorBox(error)}
      <label>Materiaal en kleur
        <select name="voorstel" required>
          <option value="">Kies een materiaal</option>
          ${choices.map((c) => html`<optgroup label="${MATERIALS[c.material].label} · ${money(c.totalCents)} (${signed(c.totalCents - o.total_cents)})">
            ${(c.colors.length ? c.colors : ['']).map((color) => html`<option value="${c.material}|${color}">${MATERIALS[c.material].label}${color ? `, ${color}` : ', kleur in overleg'}</option>`)}
          </optgroup>`)}
        </select></label>
      <label>Waarom?
        <textarea name="reden" rows="2" maxlength="500" required minlength="5" placeholder="Bijv. PLA wordt zacht in de zon, ASA niet."></textarea></label>
      <button class="btn btn-primary">Voorstel sturen</button>
    </form>
  </details>`;
}

function reviewSection(o, review, error) {
  if (o.status !== 'completed') return '';
  if (review) {
    return html`<section><h2>${o.role === 'customer' ? 'Jouw beoordeling' : 'Beoordeling'}</h2><article class="card review">${stars(review.rating)}${review.comment ? html`<p>${review.comment}</p>` : ''}</article></section>`;
  }
  if (o.role !== 'customer') return '';
  return html`<section id="beoordeling">
    <h2>Beoordeel ${o.provider_name}</h2>
    ${errorBox(error)}
    <form method="post" action="/bestellingen/${o.id}/beoordeling" class="form card">
      <fieldset class="star-input">
        <legend class="visually-hidden">Aantal sterren</legend>
        <div class="star-row">
          ${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="sterren" id="ster-${n}" value="${n}" required><label for="ster-${n}"><span class="visually-hidden">${n} ${n === 1 ? 'ster' : 'sterren'}</span>★</label>`)}
        </div>
      </fieldset>
      <label>Toelichting <span class="muted">(optioneel)</span><textarea name="toelichting" rows="3" maxlength="1000" placeholder="Hoe was de printkwaliteit en het contact?"></textarea></label>
      <button class="btn btn-primary">Beoordeling plaatsen</button>
    </form>
  </section>`;
}

function orderPage(req, res, o, { reviewError = '', proposalError = '' } = {}) {
  const review = reviewForOrder(o.id);
  const provider = o.role === 'provider';
  const admin = o.role === 'admin';
  const conversation = get('SELECT id FROM conversations WHERE customer_id = ? AND provider_id = ?', o.customer_id, o.provider_id);
  const other = provider ? o.customer_name : o.provider_name;
  const s = o.scale_pct / 100;
  const canDownload = !provider || o.status !== 'cancelled';
  const events = orderEvents(o.id);

  const body = html`
    ${pageHead(`${provider ? 'Opdracht' : 'Bestelling'} #${o.id}`, { back: admin ? adminBack(o) : `/bestellingen${provider ? '?rol=aanbieder' : '?rol=klant'}`, sub: admin ? `${o.customer_name} bij ${o.provider_name} · geplaatst op ${dateShort(o.created_at)}` : `Geplaatst op ${dateShort(o.created_at)}` })}
    ${nextStep(o, review)}
    ${decisionCard(o)}
    ${proposalSection(o, proposalError)}
    ${timeline(o)}
    ${reviewSection(o, review, reviewError)}

    <section class="card">
      ${o.model_token ? html`<div class="row-between"><strong>${o.filename}</strong>${canDownload ? html`<a class="link" href="/bestellingen/${o.id}/bestand">${icon('download')} Download</a>` : ''}</div>` : ''}
      ${o.size_x ? html`<div class="meta">${[o.size_x, o.size_y, o.size_z].map((d) => number(d * s)).join(' × ')} mm${provider && o.print_minutes ? ` · ${weight(o.weight_g)} · ${duration(o.print_minutes)} printen` : ''}</div>` : ''}
      ${briefBlock({ purpose: '', brief: o.brief, text: o.note, photos: attachmentsOf({ orderId: o.id }, 'brief') })}
      ${specList([...specs({ material: o.material, color: o.color, quality: o.quality, infill: o.infill, scalePct: o.scale_pct, quantity: o.quantity, purpose: o.purpose }, !provider || !!o.request_id), ...(provider && o.printer_name ? [['Printer', o.printer_name]] : [])])}
    </section>

    <section class="card">
      <div class="offer-head">
        ${avatar(other)}
        <div class="offer-who">${provider ? html`<strong>${other}</strong>` : html`<a href="/aanbieders/${o.provider_id}"><strong>${other}</strong></a>`}
          <div class="meta">${o.delivery === 'pickup' ? `Ophalen in ${o.provider_city}` : 'Verzenden'}</div></div>
        ${admin ? '' : conversation
          ? html`<a class="btn btn-small" href="/berichten/${conversation.id}">${icon('chat')} Bericht</a>`
          : !provider
            ? html`<form method="post" action="/berichten/start"><input type="hidden" name="aanbieder" value="${o.provider_id}"><button class="btn btn-small">${icon('chat')} Bericht</button></form>`
            : ''}
      </div>
      ${o.address ? html`<p class="address"><strong>Bezorgadres</strong>\n${o.address}</p>` : ''}
    </section>

    ${photoSection(o)}
    <section class="card">
      <dl class="price">
        ${provider || admin
          ? o.request_id ? '' : html`<div><dt>Materiaal</dt><dd>${money(o.material_cents)}</dd></div>
                 <div><dt>Printtijd</dt><dd>${money(o.machine_cents)}</dd></div>
                 <div><dt>Starttarief</dt><dd>${money(o.startup_cents)}</dd></div>`
          : o.shipping_cents ? html`<div><dt>Print</dt><dd>${money(o.total_cents - o.shipping_cents)}</dd></div>` : ''}
        ${o.shipping_cents ? html`<div><dt>${provider || admin ? `Verzendlabel (betaalt ${config.siteName})` : 'Verzending'}</dt><dd>${provider || admin ? '− ' : ''}${money(o.shipping_cents)}</dd></div>` : ''}
        <div class="price-total"><dt>${provider || admin ? 'Betaald door klant' : 'Totaal'}</dt><dd>${money(o.total_cents)}</dd></div>
        ${o.refunded_cents && o.status !== 'cancelled'
          ? provider || admin
            ? html`<div><dt>Terug aan klant (geschil)</dt><dd>− ${money(o.refunded_cents)}</dd></div>`
            : html`<div><dt>Terugbetaald</dt><dd>− ${money(o.refunded_cents)}</dd></div>
                   <div class="price-total"><dt>Netto betaald</dt><dd>${money(o.total_cents - o.refunded_cents)}</dd></div>`
          : ''}
        ${provider || admin
          ? html`<div><dt>Commissie ${config.siteName} (${config.platformFeePct}%)</dt><dd>− ${money(o.fee_cents)}</dd></div>
                 <div class="price-total"><dt>${admin ? 'Printer ontvangt' : 'Jij ontvangt'}</dt><dd>${money(o.status === 'cancelled' ? 0 : o.payout_cents)}</dd></div>`
          : ''}
      </dl>
    </section>
    ${admin && conversation ? conversationLog(conversation.id) : ''}
    ${events.length > 1
      ? html`<details class="advanced"${admin ? html` open` : ''}><summary>Verloop</summary>
          <ol class="events">${events.map((e) => html`<li><span class="muted">${dateShort(e.created_at)}</span> ${e.body}</li>`)}</ol>
        </details>`
      : ''}
    ${cancelLink(o)}`;
  res.send(layout(req, { title: `${provider ? 'Opdracht' : 'Bestelling'} #${o.id}`, body, active: 'orders' }));
}

const adminBack = (o) => {
  const d = get('SELECT id FROM disputes WHERE order_id = ? ORDER BY id DESC', o.id);
  return d ? `/geschillen/${d.id}` : '/beheer';
};

/** Foto's van het opleveren en van een probleem, voor wie ze nog niet in de volgende stap ziet. */
function photoSection(o) {
  // Wat al in de volgende stap staat, tonen we hier niet nog een keer.
  const delivery = o.role === 'customer' && o.status === 'shipped' ? [] : attachmentsOf({ orderId: o.id }, 'delivery');
  const problem = o.role === 'provider' && o.status === 'printing' ? [] : attachmentsOf({ orderId: o.id }, 'problem');
  if (!delivery.length && !problem.length) return '';
  return html`<section class="card">
    ${delivery.length ? html`<h2>Bij het opleveren</h2>${photoStrip(delivery)}` : ''}
    ${problem.length ? html`<h2>Bij het probleem</h2>${photoStrip(problem)}` : ''}
  </section>`;
}

/** Het gesprek tussen klant en printer, alleen-lezen voor de beheerder. */
function conversationLog(conversationId) {
  const messages = all(
    `SELECT m.body, m.created_at, m.sender_id, u.name FROM messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT 60`,
    conversationId,
  ).reverse();
  return html`<details class="advanced" open><summary>Gesprek tussen klant en printer</summary>
    <ol class="events">${messages.map((m) => html`<li><span class="muted">${dateShort(m.created_at)}</span> ${m.sender_id ? html`<strong>${m.name}:</strong> ` : ''}${m.body}</li>`)}</ol>
  </details>`;
}

router.get('/bestellingen/:id', (req, res, next) => {
  const order = getOrderFor(req.user, Number(req.params.id));
  if (!order) return next();
  orderPage(req, res, order);
});

router.post('/bestellingen/:id/slicer', (req, res, next) => {
  const id = Number(req.params.id);
  const order = getOrderFor(req.user, id);
  if (!order || order.role !== 'provider') return next();
  try {
    if (recordSlicer(order, req.body, { required: true })) flash(res, 'Dank je! Het prijsmodel leert hiervan.');
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    flash(res, err.message, 'error');
  }
  res.redirect(303, `/bestellingen/${id}`);
});

router.post('/bestellingen/:id/actie', (req, res) => {
  const id = Number(req.params.id);
  try {
    const actie = String(req.body.actie);
    if (actie === 'accept') {
      const order = getOrderFor(req.user, id);
      if (order?.role === 'provider' && order.status === 'paid') recordSlicer(order, req.body);
    }
    performAction(req.user, id, actie, { photos: req.body.foto, note: req.body.toelichting, reason: req.body.reden, tracking: req.body.tracking });
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    flash(res, err.message, 'error');
  }
  res.redirect(303, getOrderFor(req.user, id) ? `/bestellingen/${id}` : '/bestellingen');
});

router.post('/bestellingen/:id/beoordeling', (req, res, next) => {
  const id = Number(req.params.id);
  try {
    addReview(req.user, id, req.body.sterren, req.body.toelichting);
    flash(res, 'Bedankt voor je beoordeling!');
    res.redirect(303, `/bestellingen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    const order = getOrderFor(req.user, id);
    if (!order) return next();
    orderPage(req, res.status(400), order, { reviewError: err.message });
  }
});

/** Voert een voorstel-actie uit; bij een fout tonen we de bestelling opnieuw met de melding. */
const proposalRoute = (handler) => (req, res, next) => {
  const id = Number(req.params.id);
  try {
    const url = handler(req, id);
    res.redirect(303, url || `/bestellingen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    const order = getOrderFor(req.user, id);
    if (!order) return next();
    orderPage(req, res.status(400), order, { proposalError: err.message });
  }
};

router.post('/bestellingen/:id/voorstel', proposalRoute((req, id) => {
  const [material, color = ''] = String(req.body.voorstel || '').split('|');
  createProposal(req.user, id, material, color, req.body.reden);
}));

router.post('/bestellingen/:id/voorstel/antwoord', proposalRoute((req, id) => answerProposal(req.user, id, req.body.antwoord === 'akkoord').checkoutUrl));

router.post('/bestellingen/:id/voorstel/intrekken', proposalRoute((req, id) => {
  withdrawProposal(req.user, id);
}));

router.get('/bestellingen/:id/bestand', (req, res, next) => {
  const order = getOrderFor(req.user, Number(req.params.id));
  if (!order || !order.model_token || (order.role === 'provider' && order.status === 'cancelled')) return next();
  res.set('Cache-Control', 'private, no-store');
  res.download(modelPath({ token: order.model_token, format: order.format }), order.filename);
});
