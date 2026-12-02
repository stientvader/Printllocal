import { get, all, run, tx } from '../db.js';
import { config } from '../config.js';
import { money } from '../html.js';
import { getOffers, modelMetrics, ValidationError } from './quotes.js';
import { ensureConversation, addMessage } from './chat.js';
import {
  createPayment, confirmPayment, cancelOpenPayments, refundPayment, paymentByReference, openProposalPayment,
  refundPaymentByReference, refundPart,
} from './payments.js';
import { MATERIALS } from '../../shared/estimate.js';

const ORDER_SQL = `
  SELECT o.*, m.filename, m.format, m.size_x, m.size_y, m.size_z, m.token AS model_token,
         p.display_name AS provider_name, p.city AS provider_city, p.user_id AS provider_user_id,
         p.lead_time_days AS provider_lead_days, c.name AS customer_name,
         EXISTS (SELECT 1 FROM proposals pr WHERE pr.order_id = o.id AND pr.status = 'open') AS has_proposal
    FROM orders o
    JOIN models m ON m.id = o.model_id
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
    printing: 'Wordt geprint',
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
  const role = order.customer_id === user.id ? 'customer' : order.provider_user_id === user.id ? 'provider' : null;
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
export function createOrder(user, { token, providerId, options, color, delivery, address, note }) {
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
  if (delivery === 'shipping' && address.length < 10) throw new ValidationError('Vul een volledig verzendadres in.');

  const shippingCents = delivery === 'shipping' ? offer.shippingFeeCents : 0;
  const totalCents = offer.printCents + shippingCents;
  const feeCents = Math.round((offer.printCents * config.platformFeePct) / 100);

  return tx(() => {
    const id = run(
      `INSERT INTO orders (model_id, customer_id, provider_id, printer_name, material, color, quality, infill, scale_pct,
                           quantity, purpose, weight_g, print_minutes, material_cents, machine_cents, startup_cents, shipping_cents,
                           total_cents, fee_cents, payout_cents, delivery, address, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      model.id, user.id, offer.providerId, offer.printerName, options.material, color, options.quality, options.infill,
      options.scalePct, options.quantity, options.purpose || '', quote.totalWeightG, quote.totalMinutes, offer.materialCents, offer.machineCents,
      offer.startupCents, shippingCents, totalCents, feeCents, totalCents - feeCents, delivery, address,
      String(note || '').trim().slice(0, 1000),
    ).lastInsertRowid;
    run('UPDATE models SET user_id = ? WHERE id = ? AND user_id IS NULL', user.id, model.id);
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
        if (order.note) addMessage(ensureConversation(order.customer_id, order.provider_id), order.customer_id, order.note, { orderId: order.id });
      } else {
        // Betaald voor een bestelling die intussen is geannuleerd: meteen terugstorten.
        refundPayment(payment.order_id);
      }
    }
    return payment.order_id;
  });
}

function notify(order, actorId, body) {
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
    text: (o) => `Bestelling #${o.id} afgewezen. Het bedrag wordt teruggestort.`,
  },
  ship: {
    role: 'provider', from: ['printing'], to: 'shipped', stamp: 'shipped_at',
    text: (o) => (o.delivery === 'pickup' ? `Bestelling #${o.id} ligt klaar in ${o.provider_city}` : `Bestelling #${o.id} verzonden`),
  },
  complete: {
    role: 'customer', from: ['shipped'], to: 'completed', stamp: 'completed_at',
    text: (o) => `Bestelling #${o.id} ontvangen`,
  },
};

/** Welke acties mag deze gebruiker nu op de bestelling doen? */
export const allowedActions = (order) =>
  Object.keys(ACTIONS).filter((name) => ACTIONS[name].role === order.role && ACTIONS[name].from.includes(order.status));

export function performAction(user, orderId, name) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    const action = ACTIONS[name];
    if (!order || !action) throw new ValidationError('Bestelling niet gevonden.');
    if (!allowedActions(order).includes(name)) throw new ValidationError('Deze actie kan nu niet (meer).');

    // De statuscontrole in de WHERE voorkomt dat twee gelijktijdige acties elkaar overschrijven.
    const changed = run(
      `UPDATE orders SET status = ?, ${action.stamp} = datetime('now') WHERE id = ? AND status = ?`,
      action.to, order.id, order.status,
    ).changes;
    if (!changed) throw new ValidationError('Deze actie kan nu niet (meer).');

    // Een openstaand materiaalvoorstel vervalt zodra de bestelling verder gaat of stopt.
    run(`UPDATE proposals SET status = 'withdrawn' WHERE order_id = ? AND status = 'open'`, order.id);
    cancelOpenPayments(order.id);
    if (action.refund) refundPayment(order.id);
    if (order.paid_at) notify(order, user.id, action.text(order));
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
  return { material, colors: offer.colors, offer, quote, totalCents, feeCents, payoutCents: totalCents - feeCents };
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
  notify(order, order.customer_id, `Akkoord met ${label(proposal.material, proposal.color)}${refund > 0 ? ` · ${money(refund)} terug` : ''}`);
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
