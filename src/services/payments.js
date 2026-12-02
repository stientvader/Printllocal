import { randomBytes } from 'node:crypto';
import { get, run } from '../db.js';

// Betalingen — DEMO. Er wordt geen echt geld verplaatst.
//
// Dit bestand is de naad waar een echte betaalprovider komt. De rest van de app
// kent alleen deze vier functies:
//   createPayment  -> bij een echte PSP: betaling aanmaken, checkoutUrl is hun betaalpagina
//   confirmPayment -> bij een echte PSP: aangeroepen vanuit hun webhook, ná het
//                     opvragen van de status bij de PSP (nooit op de redirect vertrouwen)
//   refundPayment  -> refund-aanroep
//   openPayment    -> lopende betaling van een bestelling
//
// Voor een marktplaats hoort het geld niet op de eigen rekening van het platform
// te staan: gebruik Mollie Connect of Stripe Connect, die het bedrag vasthouden
// en na afronding aan de aanbieder uitbetalen (minus de commissie).

export const PSP = 'demo';

/** @param proposalId gezet bij een bijbetaling voor een materiaalvoorstel */
export function createPayment(order, proposalId = null) {
  const reference = `demo_${randomBytes(12).toString('hex')}`;
  run('INSERT INTO payments (order_id, proposal_id, psp, reference, amount_cents) VALUES (?, ?, ?, ?, ?)', order.id, proposalId, PSP, reference, order.total_cents);
  return { reference, checkoutUrl: `/betalen/${reference}` };
}

export const paymentByReference = (reference) => get('SELECT * FROM payments WHERE reference = ?', reference);

export const openPayment = (orderId) =>
  get(`SELECT * FROM payments WHERE order_id = ? AND proposal_id IS NULL AND status = 'open' ORDER BY id DESC LIMIT 1`, orderId);

export const openProposalPayment = (proposalId) =>
  get(`SELECT * FROM payments WHERE proposal_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1`, proposalId);

/** @returns true als deze aanroep de betaling op betaald heeft gezet */
export function confirmPayment(reference, method) {
  return (
    run(`UPDATE payments SET status = 'paid', method = ?, paid_at = datetime('now') WHERE reference = ? AND status = 'open'`, method, reference)
      .changes === 1
  );
}

export function cancelOpenPayments(orderId) {
  run(`UPDATE payments SET status = 'cancelled' WHERE order_id = ? AND status = 'open'`, orderId);
}

export function refundPayment(orderId) {
  run(`UPDATE payments SET status = 'refunded' WHERE order_id = ? AND status = 'paid'`, orderId);
}

export function refundPaymentByReference(reference) {
  run(`UPDATE payments SET status = 'refunded' WHERE reference = ? AND status = 'paid'`, reference);
}

/** Deel van het betaalde bedrag terugstorten, bv. als een voorgesteld materiaal goedkoper is. */
export function refundPart(orderId, cents) {
  run(
    `INSERT INTO payments (order_id, psp, reference, amount_cents, method, status) VALUES (?, ?, ?, ?, 'terugbetaling', 'refunded')`,
    orderId, PSP, `demo_refund_${randomBytes(12).toString('hex')}`, cents,
  );
}
