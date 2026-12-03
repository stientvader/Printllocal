import { get, all, run, tx } from '../db.js';
import { config } from '../config.js';
import { money } from '../html.js';
import { getOffers, modelMetrics, ValidationError, checkAddress } from './quotes.js';
import { ensureConversation, addMessage } from './chat.js';
import {
  createPayment, confirmPayment, cancelOpenPayments, refundPayment, paymentByReference, openProposalPayment,
  refundPaymentByReference, refundPart,
} from './payments.js';
import { MATERIALS, PACKAGES, packageFits } from '../../shared/estimate.js';
import { parseBrief, tokensFrom, linkAttachments } from './briefs.js';
import { settleRequest } from './requests.js';

const ORDER_SQL = `
  SELECT o.*, COALESCE(m.filename, rq.title) AS filename, m.format, m.size_x, m.size_y, m.size_z, m.token AS model_token,
         p.display_name AS provider_name, p.city AS provider_city, p.user_id AS provider_user_id,
         p.lead_time_days AS provider_lead_days, c.name AS customer_name,
         EXISTS (SELECT 1 FROM proposals pr WHERE pr.order_id = o.id AND pr.status = 'open') AS has_proposal
    FROM orders o
    LEFT JOIN models m ON m.id = o.model_id
    LEFT JOIN requests rq ON rq.id = o.request_id
    JOIN providers p ON p.id = o.provider_id
    JOIN users c ON c.id = o.customer_id`;

/** Status in gewone woorden, vanuit de kijker ('customer' of 'provider'). */
export function statusLabel(order, role = 'customer') {
  const provider = role === 'provider';
  return {
    awaiting_payment: 'Nog niet betaald',
    paid: order.has_proposal
      ? provider ? 'Voorstel verstuurd' : 'Jouw reactie nodig'
      : provider ? 'Nieuw' : 'Wacht op antwoord',
    printing: order.problem_at ? 'Probleem gemeld' : 'Wordt geprint',
    shipped: order.delivery === 'pickup' ? 'Ligt klaar' : 'Verzonden',
    completed: 'Afgerond',
    cancelled: 'Geannuleerd',
  }[order.status];
}

/** 'warn' (geel) als de kijker zelf iets moet doen, anders rustig. */
export function statusTone(order, role = 'customer') {
  const mine = role === 'provider'
    ? (order.status === 'paid' && !order.has_proposal) || order.status === 'printing'
    : order.status === 'awaiting_payment' || order.status === 'shipped' || (order.status === 'paid' && !!order.has_proposal);
  if (mine) return 'warn';
  return { completed: 'ok', cancelled: 'muted' }[order.status] || 'info';
}

/** De bestelling met de rol van deze gebruiker, of null als hij er niets mee te maken heeft. */
export function getOrderFor(user, id) {
  const order = get(`${ORDER_SQL} WHERE o.id = ?`, id);
  if (!order) return null;
  let role = order.customer_id === user.id ? 'customer' : order.provider_user_id === user.id ? 'provider' : null;
  // Een beheerder mag een bestelling met een geschil inzien (alleen lezen), zodat hij kan beslissen.
  if (!role && user.is_admin && get('SELECT 1 FROM disputes WHERE order_id = ?', order.id)) role = 'admin';
  // De aanbieder ziet een bestelling pas als die betaald is.
  if (!role || (role === 'provider' && !order.paid_at)) return null;
  return { ...order, role };
}

export const ordersAsCustomer = (userId) =>
  all(`${ORDER_SQL} WHERE o.customer_id = ? ORDER BY o.id DESC`, userId);

export const ordersAsProvider = (providerId) =>
  all(`${ORDER_SQL} WHERE o.provider_id = ? AND o.paid_at IS NOT NULL ORDER BY o.id DESC`, providerId);

/**
 * Maakt de bestelling aan. De prijs wordt hier opnieuw berekend uit de meting
 * die de server zelf van het bestand heeft gedaan; niets uit de browser telt mee.
 */
export function createOrder(user, { token, providerId, options, color, delivery, address, note, details = {}, photos = [], rights = false, pkg = '' }) {
  const model = get('SELECT * FROM models WHERE token = ?', String(token));
  if (!model) throw new ValidationError('Dit model is niet (meer) beschikbaar. Upload het opnieuw.');

  const quote = getOffers(modelMetrics(model), options, { providerId });
  const offer = quote.offers[0];
  if (!offer) throw new ValidationError('Deze aanbieder kan dit model op dit moment niet printen. Kies een andere aanbieder.');
  if (offer.providerUserId === user.id) throw new ValidationError('Je kunt geen opdracht bij jezelf plaatsen.');

  color = String(color || '').trim();
  if (offer.colors.length && !offer.colors.includes(color)) throw new ValidationError('Kies een kleur.');

  if (delivery !== 'pickup' && delivery !== 'shipping') throw new ValidationError('Kies ophalen of verzenden.');
  if (delivery === 'pickup' && !offer.pickup) throw new ValidationError('Ophalen is bij deze aanbieder niet mogelijk.');
  if (delivery === 'shipping' && !offer.shipping) throw new ValidationError('Deze aanbieder verzendt niet.');
  address = delivery === 'shipping' ? String(address || '').trim().slice(0, 300) : '';
  if (delivery === 'shipping') checkAddress(address);

  // Veel modellen op MakerWorld, Printables en Thingiverse mogen niet tegen betaling door een ander
  // geprint worden. De klant verklaart dat het wel mag; zo ligt de verantwoordelijkheid bij hem.
  if (!rights) throw new ValidationError('Bevestig dat je dit model mag laten printen.');
  const brief = parseBrief(details);
  let chosen = '';
  if (delivery === 'shipping') {
    chosen = Object.hasOwn(PACKAGES, String(pkg)) ? String(pkg) : offer.package;
    if (!packageFits(chosen, offer.package)) throw new ValidationError(`Deze print past niet in pakketmaat ${PACKAGES[chosen].label}. Kies minstens ${PACKAGES[offer.package].label}.`);
  }
  const shippingCents = chosen ? PACKAGES[chosen].cents : 0;
  const totalCents = offer.printCents + shippingCents;
  const feeCents = Math.round((offer.printCents * config.platformFeePct) / 100);

  return tx(() => {
    const id = run(
      `INSERT INTO orders (model_id, customer_id, provider_id, printer_name, material, color, quality, infill, scale_pct,
                           quantity, purpose, brief, rights_confirmed, weight_g, print_minutes, material_cents, machine_cents, startup_cents, shipping_cents,
                           total_cents, fee_cents, payout_cents, delivery, address, note, package)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      model.id, user.id, offer.providerId, offer.printerName, options.material, color, options.quality, options.infill,
      options.scalePct, options.quantity, options.purpose || '', JSON.stringify(brief), quote.totalWeightG, quote.totalMinutes, offer.materialCents, offer.machineCents,
      // Printllocal koopt het verzendlabel; de aanbieder krijgt de printprijs min commissie.
      offer.startupCents, shippingCents, totalCents, feeCents, offer.printCents - feeCents, delivery, address,
      String(note || '').trim().slice(0, 1000), chosen,
    ).lastInsertRowid;
    run('UPDATE models SET user_id = ? WHERE id = ? AND user_id IS NULL', user.id, model.id);
    linkAttachments(user.id, tokensFrom(photos), { orderId: id });
    const payment = createPayment({ id, total_cents: totalCents });
    return { id, ...payment };
  });
}

/** Verwerkt een geslaagde betaling. Veilig om twee keer aan te roepen. */
export function payOrder(reference, method) {
  return tx(() => {
    const payment = paymentByReference(reference);
    if (!payment) return null;
    if (payment.proposal_id) {
      if (confirmPayment(reference, method)) {
        const proposal = get('SELECT * FROM proposals WHERE id = ?', payment.proposal_id);
        const order = get(`${ORDER_SQL} WHERE o.id = ?`, payment.order_id);
        // Bijbetaald voor een voorstel dat intussen is vervallen: meteen terugstorten.
        if (proposal.status === 'open' && order.status === 'paid') applyProposal(order, proposal);
        else refundPaymentByReference(reference);
      }
      return payment.order_id;
    }
    if (confirmPayment(reference, method)) {
      const paid = run(
        `UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment'`,
        payment.order_id,
      ).changes;
      if (paid) {
        const order = get(`${ORDER_SQL} WHERE o.id = ?`, payment.order_id);
        notify(order, order.customer_id, `Bestelling #${order.id} betaald · ${money(order.total_cents)}`);
        if (order.request_id) {
          // Uit een aanvraag: de aanbieder heeft met zijn offerte al ja gezegd, dus het printen kan beginnen.
          run(`UPDATE orders SET status = 'printing', accepted_at = datetime('now') WHERE id = ?`, order.id);
          settleRequest(order);
        } else if (order.note) addMessage(ensureConversation(order.customer_id, order.provider_id), order.customer_id, order.note, { orderId: order.id });
      } else {
        // Betaald voor een bestelling die intussen is geannuleerd: meteen terugstorten.
        refundPayment(payment.order_id);
      }
    }
    return payment.order_id;
  });
}

export function notify(order, actorId, body) {
  addMessage(ensureConversation(order.customer_id, order.provider_id), null, body, { orderId: order.id, actorId });
}

const ACTIONS = {
  cancel: {
    role: 'customer', from: ['awaiting_payment', 'paid'], to: 'cancelled', stamp: 'cancelled_at', refund: true,
    text: (o) => `Bestelling #${o.id} geannuleerd. Het bedrag wordt teruggestort.`,
  },
  accept: {
    role: 'provider', from: ['paid'], to: 'printing', stamp: 'accepted_at',
    text: (o) => `Bestelling #${o.id} geaccepteerd`,
  },
  decline: {
    role: 'provider', from: ['paid'], to: 'cancelled', stamp: 'cancelled_at', refund: true,
    text: (o, extra) => `Bestelling #${o.id} afgewezen${extra.reason ? `: “${extra.reason}”` : ''}. Het bedrag wordt teruggestort.`,
  },
  ship: {
    role: 'provider', from: ['printing'], to: 'shipped', stamp: 'shipped_at',
    text: (o, extra) => (o.delivery === 'pickup' ? `Bestelling #${o.id} ligt klaar in ${o.provider_city}` : `Bestelling #${o.id} verzonden · track & trace ${extra.tracking}`),
  },
  // Ophalen: de aanbieder meldt dat hij de print heeft overhandigd. Vanaf dan loopt de termijn van 48 uur.
  handover: {
    role: 'provider', from: ['shipped'], to: null, stamp: 'handed_over_at', delivery: 'pickup',
    text: (o) => `Bestelling #${o.id} opgehaald`,
  },
  complete: {
    role: 'customer', from: ['shipped'], to: 'completed', stamp: 'completed_at',
    text: (o) => `Bestelling #${o.id} ontvangen`,
  },
  // De klant is niet tevreden: de bestelling gaat terug naar de aanbieder en de betaling blijft vaststaan.
  problem: {
    role: 'customer', from: ['shipped'], to: 'printing', stamp: 'problem_at',
    text: (o, extra) => `Probleem gemeld bij bestelling #${o.id}: “${extra.reason}”`,
  },
};

// Zonder reactie van de klant geldt een bestelling als ontvangen en wordt de aanbieder uitbetaald:
// bij ophalen 48 uur na de overhandiging, bij verzenden 5 dagen na verzending (1–2 dagen
// bezorgen plus 48 uur om te reageren). Een open geschil houdt de uitbetaling tegen.
export const RELEASE = { pickupHours: 48, shippingDays: 5 };

export const releaseText = (order) =>
  order.delivery === 'pickup'
    ? `${RELEASE.pickupHours} uur na het ophalen`
    : `${RELEASE.shippingDays} dagen na verzending`;

const TRACKING = /^[A-Za-z0-9-]{6,40}$/;

/** Het open geschil van een bestelling, als dat er is. */
export const openDispute = (orderId) => get(`SELECT * FROM disputes WHERE order_id = ? AND status = 'open'`, orderId);

/** Welke acties mag deze gebruiker nu op de bestelling doen? */
export const allowedActions = (order) =>
  openDispute(order.id)
    ? []
    : Object.keys(ACTIONS).filter((name) => {
        const a = ACTIONS[name];
        if (a.role !== order.role || !a.from.includes(order.status)) return false;
        if (a.delivery && a.delivery !== order.delivery) return false;
        if (name === 'handover' && order.handed_over_at) return false;
        return true;
      });

/** Waarom een knop niet (meer) werkt, in gewone woorden. Meestal is de bestelling intussen verder. */
function whyNot(order) {
  if (openDispute(order.id)) return `Er loopt een geschil. ${config.siteName} beslist; tot dan kan er niets veranderen.`;
  return {
    completed: 'Deze bestelling is al afgerond, dus dit kan niet meer. Is er toch iets mis? Stuur een bericht.',
    cancelled: 'Deze bestelling is geannuleerd, dus dit kan niet meer.',
    printing: 'De printer is al begonnen, dus dit kan niet meer.',
    shipped: order.delivery === 'pickup' ? 'De print ligt al klaar, dus dit kan niet meer.' : 'De print is al verzonden, dus dit kan niet meer.',
  }[order.status] || 'Dit kan nu niet meer: de bestelling is intussen veranderd. Bekijk hieronder de huidige stand.';
}

/** @param extra bij 'ship': { photos, note }; bij 'problem': { reason, photos }; bij 'decline': { reason } */
export function performAction(user, orderId, name, extra = {}) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    const action = ACTIONS[name];
    if (!order || !action) throw new ValidationError('Bestelling niet gevonden.');
    if (!allowedActions(order).includes(name)) throw new ValidationError(whyNot(order));
    if (name === 'decline') extra.reason = String(extra.reason ?? '').trim().slice(0, 500);
    if (name === 'problem') {
      extra.reason = String(extra.reason ?? '').trim().slice(0, 500);
      if (extra.reason.length < 10) throw new ValidationError('Beschrijf kort wat er niet klopt.');
    }
    if (name === 'ship' && order.delivery === 'shipping') {
      extra.tracking = String(extra.tracking ?? '').trim().replace(/\s+/g, '');
      if (!TRACKING.test(extra.tracking)) throw new ValidationError('Vul de track & trace-code van het pakket in.');
    }

    // De statuscontrole in de WHERE voorkomt dat twee gelijktijdige acties elkaar overschrijven.
    const changed = run(
      `UPDATE orders SET status = COALESCE(?, status), ${action.stamp} = datetime('now') WHERE id = ? AND status = ?`,
      action.to, order.id, order.status,
    ).changes;
    if (name === 'ship') {
      run(`UPDATE orders SET tracking_code = ?, handed_over_at = NULL WHERE id = ?`, extra.tracking || '', order.id);
    }
    if (!changed) throw new ValidationError(whyNot(order));

    // Een openstaand materiaalvoorstel vervalt zodra de bestelling verder gaat of stopt.
    run(`UPDATE proposals SET status = 'withdrawn' WHERE order_id = ? AND status = 'open'`, order.id);
    cancelOpenPayments(order.id);
    if (action.refund) refundPayment(order.id);
    if (name === 'problem') run('UPDATE orders SET shipped_at = NULL WHERE id = ?', order.id);
    if (name === 'ship' || name === 'problem') {
      linkAttachments(user.id, tokensFrom(extra.photos), { orderId: order.id, kind: name === 'ship' ? 'delivery' : 'problem' });
    }
    if (order.paid_at) {
      notify(order, user.id, action.text(order, extra));
      const note = name === 'ship' ? String(extra.note ?? '').trim().slice(0, 1000) : '';
      if (note) addMessage(ensureConversation(order.customer_id, order.provider_id), user.id, note, { orderId: order.id });
    }
    return order;
  });
}

export function addReview(user, orderId, rating, comment) {
  const order = getOrderFor(user, orderId);
  rating = Number(rating);
  if (!order || order.role !== 'customer' || order.status !== 'completed') throw new ValidationError('Je kunt deze bestelling (nog) niet beoordelen.');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ValidationError('Kies 1 tot 5 sterren.');
  if (get('SELECT 1 FROM reviews WHERE order_id = ?', order.id)) throw new ValidationError('Je hebt deze bestelling al beoordeeld.');

  run(
    'INSERT INTO reviews (order_id, provider_id, customer_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
    order.id, order.provider_id, user.id, rating, String(comment || '').trim().slice(0, 1000),
  );
  notify(order, user.id, `Bestelling #${order.id} beoordeeld: ${'★'.repeat(rating)}`);
}

export const reviewForOrder = (orderId) => get('SELECT * FROM reviews WHERE order_id = ?', orderId);

// ---------------------------------------------------------------- materiaalvoorstel
// De klant koos misschien een materiaal dat niet bij het doel past. De aanbieder
// kan dan, vóór het accepteren, een ander materiaal voorstellen. Pas als de klant
// akkoord is (en een eventueel verschil heeft bijbetaald) wordt de bestelling aangepast.

const label = (material, color) => MATERIALS[material].label + (color ? `, ${color}` : '');

export const openProposal = (orderId) => get(`SELECT * FROM proposals WHERE order_id = ? AND status = 'open'`, orderId);

function quoteMaterial(order, material) {
  const model = get('SELECT * FROM models WHERE id = ?', order.model_id);
  const options = { material, quality: order.quality, infill: order.infill, scalePct: order.scale_pct, quantity: order.quantity };
  const quote = getOffers(modelMetrics(model), options, { providerId: order.provider_id, includePaused: true });
  const offer = quote.offers[0];
  if (!offer) return null;
  const totalCents = offer.printCents + order.shipping_cents;
  const feeCents = Math.round((offer.printCents * config.platformFeePct) / 100);
  return { material, colors: offer.colors, offer, quote, totalCents, feeCents, payoutCents: offer.printCents - feeCents };
}

/** De andere materialen waarin deze aanbieder de bestelling kan printen, met de nieuwe prijs. */
export function proposalChoices(order) {
  return all('SELECT material FROM provider_materials WHERE provider_id = ? AND material != ? ORDER BY id', order.provider_id, order.material)
    .filter((m) => Object.hasOwn(MATERIALS, m.material))
    .map((m) => quoteMaterial(order, m.material))
    .filter(Boolean);
}

export function createProposal(user, orderId, material, color, note) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    if (!order || order.role !== 'provider') throw new ValidationError('Bestelling niet gevonden.');
    if (order.status !== 'paid') throw new ValidationError('Een ander materiaal voorstellen kan alleen vóór het accepteren.');
    if (openProposal(order.id)) throw new ValidationError('Er staat al een voorstel open bij de klant.');

    material = String(material);
    const choice = Object.hasOwn(MATERIALS, material) && material !== order.material ? quoteMaterial(order, material) : null;
    if (!choice || !get('SELECT 1 FROM provider_materials WHERE provider_id = ? AND material = ?', order.provider_id, material)) {
      throw new ValidationError('Kies een materiaal dat je aanbiedt en waarin dit model past.');
    }
    color = String(color || '').trim();
    if (choice.colors.length ? !choice.colors.includes(color) : color) throw new ValidationError('Kies een kleur die je in dit materiaal hebt.');
    note = String(note || '').trim().slice(0, 500);
    if (note.length < 5) throw new ValidationError('Leg de klant kort uit waarom je dit materiaal voorstelt.');

    const { offer, quote } = choice;
    run(
      `INSERT INTO proposals (order_id, material, color, note, printer_name, weight_g, print_minutes, material_cents,
                              machine_cents, startup_cents, total_cents, fee_cents, payout_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      order.id, material, color, note, offer.printerName, quote.totalWeightG, quote.totalMinutes, offer.materialCents,
      offer.machineCents, offer.startupCents, choice.totalCents, choice.feeCents, choice.payoutCents,
    );
    notify(order, user.id, `Voorstel voor bestelling #${order.id}: ${label(material, color)} in plaats van ${label(order.material, order.color)}, ${money(choice.totalCents)}`);
  });
}

function applyProposal(order, proposal) {
  run(
    `UPDATE orders SET material = ?, color = ?, printer_name = ?, weight_g = ?, print_minutes = ?, material_cents = ?,
            machine_cents = ?, startup_cents = ?, total_cents = ?, fee_cents = ?, payout_cents = ?,
            status = 'printing', accepted_at = datetime('now')
      WHERE id = ? AND status = 'paid'`,
    proposal.material, proposal.color, proposal.printer_name, proposal.weight_g, proposal.print_minutes, proposal.material_cents,
    proposal.machine_cents, proposal.startup_cents, proposal.total_cents, proposal.fee_cents, proposal.payout_cents, order.id,
  );
  run(`UPDATE proposals SET status = 'accepted' WHERE id = ?`, proposal.id);
  const refund = order.total_cents - proposal.total_cents;
  if (refund > 0) refundPart(order.id, refund);
  const change = refund > 0 ? ` · ${money(refund)} terug` : refund < 0 ? ` · ${money(-refund)} bijbetaald` : '';
  notify(order, order.customer_id, `Akkoord met ${label(proposal.material, proposal.color)}${change}`);
}

/**
 * Antwoord van de klant. Bij akkoord op een duurder materiaal volgt eerst een
 * bijbetaling; de bestelling verandert pas als die binnen is.
 * @returns {{ checkoutUrl?: string }}
 */
export function answerProposal(user, orderId, accept) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    const proposal = order && openProposal(order.id);
    if (!order || order.role !== 'customer' || !proposal || order.status !== 'paid') throw new ValidationError('Er staat geen voorstel (meer) open.');

    if (!accept) {
      run(`UPDATE proposals SET status = 'declined' WHERE id = ?`, proposal.id);
      cancelOpenPayments(order.id);
      notify(order, user.id, `Voorstel afgewezen: het blijft ${label(order.material, order.color)}`);
      return {};
    }
    const extra = proposal.total_cents - order.total_cents;
    if (extra > 0) {
      const payment = openProposalPayment(proposal.id) || createPayment({ id: order.id, total_cents: extra }, proposal.id);
      return { checkoutUrl: `/betalen/${payment.reference}` };
    }
    applyProposal(order, proposal);
    return {};
  });
}

export function withdrawProposal(user, orderId) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    const proposal = order && openProposal(order.id);
    if (!order || order.role !== 'provider' || !proposal) throw new ValidationError('Er staat geen voorstel (meer) open.');
    run(`UPDATE proposals SET status = 'withdrawn' WHERE id = ?`, proposal.id);
    cancelOpenPayments(order.id);
    notify(order, user.id, `Voorstel voor ${label(proposal.material, proposal.color)} ingetrokken`);
  });
}

/**
 * Rondt verzonden bestellingen af waar de klant te lang niet op reageert, zodat
 * de aanbieder niet eeuwig op zijn geld wacht. Draait bij de start en daarna elk uur.
 */
export function autoComplete() {
  const due = all(
    `${ORDER_SQL}
      WHERE o.status = 'shipped'
        AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id AND d.status = 'open')
        AND ((o.delivery = 'pickup' AND o.handed_over_at <= datetime('now', ?))
          OR (o.delivery = 'shipping' AND o.shipped_at <= datetime('now', ?)))`,
    `-${RELEASE.pickupHours} hours`, `-${RELEASE.shippingDays} days`,
  );
  for (const order of due) {
    const done = run(`UPDATE orders SET status = 'completed', completed_at = datetime('now') WHERE id = ? AND status = 'shipped'`, order.id).changes;
    if (done) notify(order, null, `Bestelling #${order.id} afgerond: geen reactie binnen ${releaseText(order)}`);
  }
  return due.length;
}

/** Het verloop van een bestelling: de automatische berichten, oudste eerst. */
export const orderEvents = (orderId) =>
  all('SELECT body, created_at FROM messages WHERE order_id = ? AND sender_id IS NULL ORDER BY id', orderId);
