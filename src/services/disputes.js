import { get, all, run, tx } from '../db.js';
import { money } from '../html.js';
import { config } from '../config.js';
import { ValidationError } from './quotes.js';
import { getOrderFor, openDispute, notify } from './orders.js';
import { refundPayment, refundPart } from './payments.js';
import { tokensFrom, linkAttachments } from './briefs.js';

// Geschillen: als klant en aanbieder er na een probleemmelding niet uitkomen, beslist
// Printllocal. Beide kanten schrijven eerst los van elkaar hun verhaal ("pitch"), zonder
// dat ze dat van de ander zien; zo reageert niemand alleen op de ander. Daarna komen beide
// verhalen in beeld, kan de beheerder vragen stellen in een gesprek met z'n drieën, en beslist hij.

/** Zoveel uur hebben beide kanten om hun verhaal te doen. */
export const STATEMENT_HOURS = 48;

export const DECISIONS = {
  reprint: 'Opnieuw printen door de aanbieder',
  refund: 'Geld terug aan de klant',
  partial: 'Deel van het geld terug',
  reject: 'Klacht afgewezen, de aanbieder wordt betaald',
};

/**
 * Een geschil openen kan als er iets mis is na de levering: de klant zodra de print
 * er is, en beide kanten zodra er een probleem gemeld is.
 */
export function canOpenDispute(order) {
  if (openDispute(order.id)) return false;
  if (order.role === 'customer') return order.status === 'shipped' || (order.status === 'printing' && !!order.problem_at);
  if (order.role === 'provider') return !!order.problem_at && ['printing', 'shipped'].includes(order.status);
  return false;
}

export function openNewDispute(user, orderId, src) {
  return tx(() => {
    const order = getOrderFor(user, orderId);
    if (!order || !canOpenDispute(order)) throw new ValidationError('Een geschil openen kan nu niet.');
    const statement = String(src.verhaal ?? '').trim().slice(0, 2000);
    if (statement.length < 20) throw new ValidationError('Vertel in een paar zinnen wat er aan de hand is.');

    const side = order.role === 'customer' ? 'customer' : 'provider';
    const id = run(
      `INSERT INTO disputes (order_id, opened_by, ${side}_statement, ${side}_submitted_at, deadline)
       VALUES (?, ?, ?, datetime('now'), datetime('now', ?))`,
      order.id, user.id, statement, `+${STATEMENT_HOURS} hours`,
    ).lastInsertRowid;
    linkAttachments(user.id, tokensFrom(src.foto), { orderId: order.id, kind: 'problem' });
    addDisputeMessage(id, null, `${side === 'customer' ? order.customer_name : order.provider_name} vraagt Printllocal om te beslissen.`);
    notify(order, user.id, `Geschil geopend bij bestelling #${order.id}: Printllocal beslist`);
    return id;
  });
}

const DISPUTE_SQL = `
  SELECT d.*, o.customer_id, o.provider_id, o.total_cents, o.payout_cents, o.status AS order_status, o.delivery,
         p.user_id AS provider_user_id, p.display_name AS provider_name, c.name AS customer_name,
         (d.deadline <= datetime('now')) AS deadline_passed
    FROM disputes d
    JOIN orders o ON o.id = d.order_id
    JOIN providers p ON p.id = o.provider_id
    JOIN users c ON c.id = o.customer_id`;

/** Het geschil met de rol van de kijker: 'customer', 'provider' of 'admin'. */
export function getDisputeFor(user, id) {
  const d = get(`${DISPUTE_SQL} WHERE d.id = ?`, id);
  if (!d) return null;
  const role = d.customer_id === user.id ? 'customer' : d.provider_user_id === user.id ? 'provider' : user.is_admin ? 'admin' : null;
  if (!role) return null;
  // De verhalen worden pas zichtbaar als beide er zijn, of als de termijn voorbij is.
  const revealed = role === 'admin' || d.status === 'resolved' || !!d.deadline_passed || (!!d.customer_submitted_at && !!d.provider_submitted_at);
  return { ...d, role, revealed };
}

export const disputeMessages = (id) =>
  all(
    `SELECT m.*, u.name AS author, u.is_admin FROM dispute_messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.dispute_id = ? ORDER BY m.id`,
    id,
  );

export function addDisputeMessage(disputeId, userId, body) {
  run('INSERT INTO dispute_messages (dispute_id, user_id, body) VALUES (?, ?, ?)', disputeId, userId, body);
}

export function submitStatement(user, id, src) {
  const d = getDisputeFor(user, id);
  if (!d || d.role === 'admin' || d.status !== 'open') throw new ValidationError('Dit geschil is gesloten.');
  if (d[`${d.role}_submitted_at`]) throw new ValidationError('Je hebt je verhaal al gedaan. Vul het aan in het gesprek hieronder.');
  const statement = String(src.verhaal ?? '').trim().slice(0, 2000);
  if (statement.length < 20) throw new ValidationError('Vertel in een paar zinnen wat er aan de hand is.');
  run(`UPDATE disputes SET ${d.role}_statement = ?, ${d.role}_submitted_at = datetime('now') WHERE id = ?`, statement, d.id);
  linkAttachments(user.id, tokensFrom(src.foto), { orderId: d.order_id, kind: 'problem' });
  addDisputeMessage(d.id, null, `${d.role === 'customer' ? d.customer_name : d.provider_name} heeft zijn of haar kant van het verhaal gedaan.`);
}

export function postDisputeMessage(user, id, body) {
  const d = getDisputeFor(user, id);
  if (!d || d.status !== 'open') throw new ValidationError('Dit geschil is gesloten.');
  // Het gesprek opent pas na de verhalen, zodat die echt los van elkaar geschreven worden.
  if (!d.revealed) throw new ValidationError('Het gesprek opent zodra beide kanten hun verhaal hebben gedaan.');
  body = String(body ?? '').trim().slice(0, 2000);
  if (!body) throw new ValidationError('Typ eerst een bericht.');
  addDisputeMessage(d.id, user.id, body);
}

/** De beslissing van de beheerder. Alles in één transactie: status, geld en berichten. */
export function decideDispute(admin, id, src) {
  return tx(() => {
    const d = getDisputeFor(admin, id);
    if (!d || d.role !== 'admin' || d.status !== 'open') throw new ValidationError('Dit geschil is al beslist.');
    const decision = String(src.beslissing);
    if (!Object.hasOwn(DECISIONS, decision)) throw new ValidationError('Kies een beslissing.');
    const note = String(src.toelichting ?? '').trim().slice(0, 1000);
    if (note.length < 10) throw new ValidationError('Leg de beslissing kort uit; beide kanten lezen dit.');

    let refundCents = 0;
    const order = get('SELECT * FROM orders WHERE id = ?', d.order_id);
    // Een deel terug gaat over de printprijs; het verzendlabel is al gebruikt. Alles terug kan met 'refund'.
    const printCents = order.total_cents - order.shipping_cents;
    if (decision === 'partial') {
      refundCents = Math.round(Number(String(src.bedrag ?? '').replace(/[€\s]/g, '').replace(',', '.')) * 100);
      if (!Number.isFinite(refundCents) || refundCents < 1 || refundCents >= printCents) {
        throw new ValidationError(`Vul een bedrag in tussen € 0,01 en ${money(printCents - 1)} (de printprijs). Alles terug? Kies "Geld terug aan de klant".`);
      }
    }

    if (decision === 'reprint') {
      run(`UPDATE orders SET status = 'printing', shipped_at = NULL, handed_over_at = NULL WHERE id = ?`, order.id);
    } else if (decision === 'refund') {
      refundCents = order.total_cents;
      run(`UPDATE orders SET status = 'cancelled', cancelled_at = datetime('now'), refunded_cents = ? WHERE id = ?`, refundCents, order.id);
      refundPayment(order.id);
    } else {
      if (decision === 'partial') {
        refundPart(order.id, refundCents);
        // Het teruggestorte deel gaat van de printprijs af; de commissie geldt alleen nog over wat overblijft.
        const feeCents = Math.round(((printCents - refundCents) * config.platformFeePct) / 100);
        run('UPDATE orders SET refunded_cents = ?, fee_cents = ?, payout_cents = ? WHERE id = ?', refundCents, feeCents, printCents - refundCents - feeCents, order.id);
      }
      run(`UPDATE orders SET status = 'completed', completed_at = datetime('now') WHERE id = ?`, order.id);
    }

    run(
      `UPDATE disputes SET status = 'resolved', decision = ?, refund_cents = ?, decision_note = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?`,
      decision, refundCents, note, admin.id, d.id,
    );
    const summary = `${DECISIONS[decision]}${refundCents && decision === 'partial' ? ` (${money(refundCents)})` : ''}`;
    addDisputeMessage(d.id, null, `Beslissing: ${summary}. ${note}`);
    const full = getOrderFor({ id: d.customer_id }, d.order_id);
    notify(full, admin.id, `Printllocal heeft beslist over bestelling #${d.order_id}: ${summary}`);
  });
}

export const disputesForAdmin = () =>
  all(`${DISPUTE_SQL} ORDER BY d.status = 'open' DESC, d.id DESC LIMIT 100`);

export const openDisputeCount = () => get(`SELECT COUNT(*) AS n FROM disputes WHERE status = 'open'`).n;
