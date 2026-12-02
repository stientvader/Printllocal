import { Router } from 'express';
import { get } from '../db.js';
import { config } from '../config.js';
import { html, raw, money, duration, weight, number, layer, dateShort } from '../html.js';
import { layout, icon, avatar, rating, stars, statusBadge, pageHead, errorBox, emptyState, checked, selected } from '../views.js';
import { requireUser } from '../services/auth.js';
import { flash } from '../flash.js';
import { getOffers, parseOptions, optionsQuery, modelMetrics, ValidationError } from '../services/quotes.js';
import {
  createOrder, payOrder, getOrderFor, ordersAsCustomer, ordersAsProvider, allowedActions, performAction,
  addReview, reviewForOrder, openProposal, proposalChoices, createProposal, answerProposal, withdrawProposal,
} from '../services/orders.js';
import { paymentByReference, openPayment } from '../services/payments.js';
import { MATERIALS, QUALITIES, INFILLS, PURPOSES } from '../../shared/estimate.js';
import { modelPath } from './print.js';

export const router = Router();
router.use(['/bestellen', '/betalen', '/bestellingen'], requireUser);

const infillLabel = (value) => INFILLS.find((i) => i.value === value)?.label ?? `${value}%`;

function specs({ material, color, quality, infill, scalePct, quantity, purpose }) {
  const resin = MATERIALS[material].tech === 'RESIN';
  return [
    PURPOSES[purpose] ? ['Waar het voor is', PURPOSES[purpose].label] : null,
    ['Materiaal', MATERIALS[material].label + (color ? `, ${color}` : '')],
    resin ? null : ['Kwaliteit', `${QUALITIES[quality].label} (${layer(QUALITIES[quality].layer)})`],
    resin ? null : ['Vulling', `${infillLabel(infill)} (${infill}%)`],
    scalePct !== 100 ? ['Schaal', `${scalePct}%`] : null,
    ['Aantal', `${quantity}×`],
  ].filter(Boolean);
}

const specList = (rows) => html`<dl class="spec">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

// ---------------------------------------------------------------- afrekenen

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
  const delivery = values.levering || (offer.pickup ? 'pickup' : 'shipping');
  const shippingCents = delivery === 'shipping' ? offer.shippingFeeCents : 0;
  const backUrl = `/nieuw?model=${model.token}&${optionsQuery(options)}`;

  const body = html`
    ${pageHead('Afrekenen', { back: backUrl })}
    ${errorBox(error)}

    <section class="card">
      <div class="row-between"><strong>${model.filename}</strong><a class="link" href="${backUrl}">Wijzig</a></div>
      <div class="meta">${quote.estimate.size.map((d) => number(d)).join(' × ')} mm · ${weight(quote.totalWeightG)} · ${duration(quote.totalMinutes)} printen</div>
      ${specList(specs(options))}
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
        ? html`<label>Kleur<select name="kleur" required>
            <option value="">Kies een kleur</option>
            ${offer.colors.map((c) => html`<option${selected(c === values.kleur)}>${c}</option>`)}
          </select></label>`
        : ''}

      <fieldset>
        <legend>Levering</legend>
        <div class="pills pills-1">
          ${offer.pickup
            ? html`<label class="pill"><input type="radio" name="levering" value="pickup" data-fee="0"${checked(delivery === 'pickup')}>
                <span><strong>Ophalen in ${offer.city}</strong><small>Gratis · je spreekt een moment af via berichten</small></span></label>`
            : ''}
          ${offer.shipping
            ? html`<label class="pill"><input type="radio" name="levering" value="shipping" data-fee="${offer.shippingFeeCents}"${checked(delivery === 'shipping')}>
                <span><strong>Verzenden</strong><small>+ ${money(offer.shippingFeeCents)}</small></span></label>`
            : ''}
        </div>
      </fieldset>

      <label id="address-field"${delivery === 'shipping' ? '' : raw(' hidden')}>Verzendadres
        <textarea name="adres" rows="3" maxlength="300" autocomplete="street-address" placeholder="Naam, straat en huisnummer, postcode en plaats">${values.adres ?? ''}</textarea></label>

      <label>Bericht voor ${offer.name} <span class="muted">(optioneel)</span>
        <textarea name="opmerking" rows="2" maxlength="1000" placeholder="Bijvoorbeeld waar de print voor is">${values.opmerking ?? ''}</textarea></label>

      <section class="card">
        <dl class="price" id="price" data-print="${offer.printCents}">
          <div><dt>Materiaal (${weight(quote.totalWeightG)})</dt><dd>${money(offer.materialCents)}</dd></div>
          <div><dt>Printtijd (${duration(quote.totalMinutes)})</dt><dd>${money(offer.machineCents)}</dd></div>
          <div><dt>Starttarief</dt><dd>${money(offer.startupCents)}</dd></div>
          <div><dt>Verzending</dt><dd id="price-shipping">${money(shippingCents)}</dd></div>
          <div class="price-total"><dt>Totaal</dt><dd id="price-total">${money(offer.printCents + shippingCents)}</dd></div>
        </dl>
      </section>

      <button class="btn btn-accent btn-large btn-block">Verder naar betalen</button>
      <p class="muted small center">${icon('shield')} Je betaling staat vast tot je de print hebt ontvangen.</p>
    </form>`;
  res.send(layout(req, { title: 'Afrekenen', body, active: 'print' }));
}

router.get('/bestellen', (req, res) => {
  try {
    checkoutPage(req, res, loadCheckout(req.query));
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
      color: b.kleur, delivery: b.levering, address: b.adres, note: b.opmerking,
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
        <div class="muted">Te betalen aan ${config.siteName}</div>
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
        <a class="btn btn-block" href="/bestellingen/${order.id}">Later betalen</a>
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
    if (order.status === 'printing') flash(res, `Bijbetaling geslaagd. ${order.provider_name} gaat aan de slag.`);
  } else if (order.status === 'paid') {
    flash(res, `Betaling geslaagd. ${order.provider_name} heeft je opdracht ontvangen.`);
  }
  res.redirect(303, `/bestellingen/${order.id}`);
});

// ---------------------------------------------------------------- overzicht

const orderCard = (o, asProvider) => html`
  <a class="card order-card" href="/bestellingen/${o.id}">
    <div class="row-between"><strong>${o.filename}</strong>${statusBadge(o)}</div>
    <div class="meta">#${o.id} · ${asProvider ? o.customer_name : o.provider_name} · ${dateShort(o.created_at)}</div>
    <div class="row-between"><span class="muted">${MATERIALS[o.material].label}${o.color ? `, ${o.color}` : ''} · ${o.quantity}×</span><strong>${money(asProvider ? o.payout_cents : o.total_cents)}</strong></div>
  </a>`;

router.get('/bestellingen', (req, res) => {
  // Aanbieders zien standaard hun opdrachten; hun eigen aankopen staan onder ?rol=klant.
  const isProvider = !!req.user.provider_id;
  const showProvider = isProvider && req.query.rol !== 'klant';
  const orders = showProvider ? ordersAsProvider(req.user.provider_id) : ordersAsCustomer(req.user.id);

  const body = html`
    ${pageHead('Bestellingen')}
    ${isProvider
      ? html`<div class="segmented">
          <a href="/bestellingen?rol=aanbieder"${showProvider ? raw(' aria-current="page"') : ''}>Opdrachten voor mij</a>
          <a href="/bestellingen?rol=klant"${showProvider ? '' : raw(' aria-current="page"')}>Mijn bestellingen</a>
        </div>`
      : ''}
    ${orders.length
      ? html`<div class="stack">${orders.map((o) => orderCard(o, showProvider))}</div>`
      : showProvider
        ? emptyState('Je hebt nog geen opdrachten ontvangen. Zorg dat je profiel compleet is en je op beschikbaar staat.', '/aanbieder', 'Naar mijn dashboard')
        : emptyState('Je hebt nog niets besteld.', '/nieuw', 'Upload je eerste model')}`;
  res.send(layout(req, { title: 'Bestellingen', body, active: 'orders' }));
});

// ---------------------------------------------------------------- detail

function timeline(o) {
  if (o.status === 'cancelled' || o.status === 'awaiting_payment') return '';
  const steps = [
    ['Betaald', o.paid_at],
    ['In productie', o.accepted_at],
    [o.delivery === 'pickup' ? 'Ligt klaar' : 'Verzonden', o.shipped_at],
    ['Afgerond', o.completed_at],
  ];
  return html`<ol class="timeline">${steps.map(([label, at], i) => {
    const next = steps[i + 1];
    const state = !at ? 'todo' : next && !next[1] ? 'current' : 'done';
    return html`<li class="is-${state}"><span class="dot">${at ? icon('check') : ''}</span><div>${label}${at ? html`<small>${dateShort(at)}</small>` : ''}</div></li>`;
  })}</ol>`;
}

const actionButton = (o, action, label, cls = 'btn-primary', confirm = '') => html`
  <form method="post" action="/bestellingen/${o.id}/actie">
    <input type="hidden" name="actie" value="${action}">
    <button class="btn ${cls} btn-block"${confirm ? html` data-confirm="${confirm}"` : ''}>${label}</button>
  </form>`;

function nextStep(o, review) {
  const can = allowedActions(o);
  const cust = o.role === 'customer';
  const pay = cust && o.status === 'awaiting_payment' ? openPayment(o.id) : null;
  const proposed = o.status === 'paid' && !!openProposal(o.id);

  const text = {
    awaiting_payment: 'Je bestelling is nog niet betaald. De aanbieder ziet hem pas na betaling.',
    paid: proposed
      ? cust
        ? `${o.provider_name} wil je opdracht graag in een ander materiaal printen. Bekijk het voorstel hieronder.`
        : `Je wacht op het antwoord van ${o.customer_name} op je voorstel. Accepteer je nu toch, dan vervalt het voorstel.`
      : cust
        ? `${o.provider_name} heeft je opdracht ontvangen en laat weten of het gaat lukken.`
        : 'Nieuwe opdracht. Download het bestand, controleer of je het kunt printen en accepteer de opdracht.',
    printing: cust
      ? `${o.provider_name} is met je print bezig.`
      : `Print de opdracht en markeer hem daarna als ${o.delivery === 'pickup' ? 'klaar om op te halen' : 'verzonden'}.`,
    shipped: cust
      ? o.delivery === 'pickup'
        ? `Je print ligt klaar in ${o.provider_city}. Spreek via berichten af wanneer je hem ophaalt en bevestig daarna de ontvangst.`
        : 'Je print is onderweg. Bevestig de ontvangst zodra hij binnen is.'
      : `Zodra ${o.customer_name} de ontvangst bevestigt, wordt ${money(o.payout_cents)} aan je uitbetaald.`,
    completed: cust
      ? review ? 'Bedankt voor je beoordeling.' : `Hoe was je ervaring met ${o.provider_name}?`
      : `Afgerond. ${money(o.payout_cents)} is aan je uitbetaald.`,
    cancelled: o.paid_at ? 'Deze bestelling is geannuleerd en het bedrag is teruggestort.' : 'Deze bestelling is geannuleerd.',
  }[o.status];

  return html`<section class="card next-step">
    <p>${text}</p>
    ${pay ? html`<a class="btn btn-accent btn-block" href="/betalen/${pay.reference}">Nu betalen · ${money(o.total_cents)}</a>` : ''}
    ${can.includes('accept') ? actionButton(o, 'accept', proposed ? `Toch accepteren in ${MATERIALS[o.material].label}` : 'Opdracht accepteren', proposed ? '' : 'btn-primary') : ''}
    ${can.includes('decline') ? actionButton(o, 'decline', 'Afwijzen', '', 'Weet je zeker dat je deze opdracht wilt afwijzen? De klant krijgt het bedrag terug.') : ''}
    ${can.includes('ship') ? actionButton(o, 'ship', o.delivery === 'pickup' ? 'Markeer als klaar om op te halen' : 'Markeer als verzonden') : ''}
    ${can.includes('complete') ? actionButton(o, 'complete', 'Ik heb mijn print ontvangen', 'btn-accent', `Hiermee geef je de betaling vrij aan ${o.provider_name}. Doorgaan?`) : ''}
    ${can.includes('cancel') ? actionButton(o, 'cancel', 'Bestelling annuleren', '', 'Weet je zeker dat je deze bestelling wilt annuleren?') : ''}
  </section>`;
}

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
      <p class="hint">Twijfel je? Stuur ${o.provider_name} een bericht. Zolang je niet reageert verandert er niets.</p>
    </section>`;
  }
  if (o.role !== 'provider') return '';
  if (proposal) {
    return html`<section class="card proposal" id="voorstel">
      <h2>Je voorstel staat open</h2>
      <p>${materialLabel(proposal.material, proposal.color)} voor ${money(proposal.total_cents)} (${signed(diff)}). ${o.customer_name} moet nog reageren.</p>
      <form method="post" action="/bestellingen/${o.id}/voorstel/intrekken"><button class="btn btn-block">Voorstel intrekken</button></form>
    </section>`;
  }
  const choices = proposalChoices(o);
  if (!choices.length) return '';
  return html`<details class="advanced" id="voorstel"${error ? html` open` : ''}>
    <summary>Past een ander materiaal beter? Doe een voorstel</summary>
    <form method="post" action="/bestellingen/${o.id}/voorstel" class="form">
      <p class="hint">${PURPOSES[o.purpose] ? `De klant gaf aan: “${PURPOSES[o.purpose].label.toLowerCase()}”. ` : ''}De klant ziet de nieuwe prijs en moet akkoord geven voordat er iets verandert.</p>
      ${errorBox(error)}
      <label>Materiaal en kleur
        <select name="voorstel" required>
          <option value="">Kies een materiaal</option>
          ${choices.map((c) => html`<optgroup label="${MATERIALS[c.material].label} · ${money(c.totalCents)} (${signed(c.totalCents - o.total_cents)})">
            ${(c.colors.length ? c.colors : ['']).map((color) => html`<option value="${c.material}|${color}">${MATERIALS[c.material].label}${color ? `, ${color}` : ', kleur in overleg'}</option>`)}
          </optgroup>`)}
        </select></label>
      <label>Waarom raad je dit aan?
        <textarea name="reden" rows="3" maxlength="500" required minlength="5" placeholder="Bijvoorbeeld: PLA wordt zacht in de zon, ASA blijft goed."></textarea></label>
      <button class="btn btn-primary">Voorstel sturen</button>
    </form>
  </details>`;
}

function reviewSection(o, review, error) {
  if (o.status !== 'completed') return '';
  if (review) {
    return html`<section><h2>Beoordeling</h2><article class="card review">${stars(review.rating)}${review.comment ? html`<p>${review.comment}</p>` : ''}</article></section>`;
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
  const conversation = get('SELECT id FROM conversations WHERE customer_id = ? AND provider_id = ?', o.customer_id, o.provider_id);
  const other = provider ? o.customer_name : o.provider_name;
  const s = o.scale_pct / 100;
  const canDownload = !provider || o.status !== 'cancelled';

  const body = html`
    ${pageHead(`Bestelling #${o.id}`, { back: `/bestellingen${provider ? '?rol=aanbieder' : '?rol=klant'}` })}
    <div class="row-between">${statusBadge(o)}<span class="muted small">Geplaatst op ${dateShort(o.created_at)}</span></div>
    ${timeline(o)}
    ${nextStep(o, review)}
    ${proposalSection(o, proposalError)}
    ${reviewSection(o, review, reviewError)}

    <section class="card">
      <div class="row-between"><strong>${o.filename}</strong>${canDownload ? html`<a class="link" href="/bestellingen/${o.id}/bestand">${icon('download')} Download</a>` : ''}</div>
      <div class="meta">${[o.size_x, o.size_y, o.size_z].map((d) => number(d * s)).join(' × ')} mm · ${weight(o.weight_g)} · ${duration(o.print_minutes)} printen</div>
      ${specList([...specs({ material: o.material, color: o.color, quality: o.quality, infill: o.infill, scalePct: o.scale_pct, quantity: o.quantity, purpose: o.purpose }), ['Printer', o.printer_name]])}
    </section>

    <section class="card">
      <div class="offer-head">
        ${avatar(other)}
        <div class="offer-who"><strong>${other}</strong><div class="meta">${provider ? 'Klant' : html`<a class="link" href="/aanbieders/${o.provider_id}">Aanbieder in ${o.provider_city}</a>`}</div></div>
        ${conversation
          ? html`<a class="btn btn-small" href="/berichten/${conversation.id}">${icon('chat')} Bericht</a>`
          : !provider
            ? html`<form method="post" action="/berichten/start"><input type="hidden" name="aanbieder" value="${o.provider_id}"><button class="btn btn-small">${icon('chat')} Bericht</button></form>`
            : ''}
      </div>
      <ul class="facts">
        <li>${icon('truck')} ${o.delivery === 'pickup' ? `Ophalen in ${o.provider_city}` : 'Verzenden'}</li>
      </ul>
      ${o.address ? html`<p class="address">${o.address}</p>` : ''}
      ${o.note ? html`<p class="muted small">Opmerking van de klant: “${o.note}”</p>` : ''}
    </section>

    <section class="card">
      <dl class="price">
        <div><dt>Materiaal</dt><dd>${money(o.material_cents)}</dd></div>
        <div><dt>Printtijd</dt><dd>${money(o.machine_cents)}</dd></div>
        <div><dt>Starttarief</dt><dd>${money(o.startup_cents)}</dd></div>
        ${o.shipping_cents ? html`<div><dt>Verzending</dt><dd>${money(o.shipping_cents)}</dd></div>` : ''}
        <div class="price-total"><dt>${provider ? 'Betaald door klant' : 'Totaal'}</dt><dd>${money(o.total_cents)}</dd></div>
        ${provider
          ? html`<div><dt>Commissie ${config.siteName} (${config.platformFeePct}%)</dt><dd>− ${money(o.fee_cents)}</dd></div>
                 <div class="price-total"><dt>Jij ontvangt</dt><dd>${money(o.payout_cents)}</dd></div>`
          : ''}
      </dl>
    </section>`;
  res.send(layout(req, { title: `Bestelling #${o.id}`, body, active: 'orders' }));
}

router.get('/bestellingen/:id', (req, res, next) => {
  const order = getOrderFor(req.user, Number(req.params.id));
  if (!order) return next();
  orderPage(req, res, order);
});

router.post('/bestellingen/:id/actie', (req, res) => {
  const id = Number(req.params.id);
  try {
    performAction(req.user, id, String(req.body.actie));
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
  if (!order || (order.role === 'provider' && order.status === 'cancelled')) return next();
  res.set('Cache-Control', 'private, no-store');
  res.download(modelPath({ token: order.model_token, format: order.format }), order.filename);
});
