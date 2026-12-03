import { get, all, run, tx } from '../db.js';
import { config } from '../config.js';
import { money } from '../html.js';
import { isCity, distanceKm } from '../cities.js';
import { ValidationError, checkAddress } from './quotes.js';
import { parseBrief, tokensFrom, linkAttachments, copyRequestAttachments } from './briefs.js';
import { ensureConversation, addMessage } from './chat.js';
import { createPayment, cancelOpenPayments } from './payments.js';
import { MATERIALS, PURPOSES, LIMITS, PACKAGES } from '../../shared/estimate.js';

// Aanvragen: de klant beschrijft wat hij nodig heeft (met of zonder 3D-bestand),
// aanbieders sturen een offerte, de klant kiest er een en betaalt. Daarna loopt
// het als elke andere bestelling.

export const MIN_OFFER_CENTS = 500;

const REQUEST_SQL = `
  SELECT r.*, u.name AS customer_name, m.filename, m.size_x, m.size_y, m.size_z,
         (SELECT COUNT(*) FROM offers f WHERE f.request_id = r.id AND f.status = 'open') AS offer_count
    FROM requests r
    JOIN users u ON u.id = r.customer_id
    LEFT JOIN models m ON m.id = r.model_id`;

const OFFER_SQL = `
  SELECT f.*, p.display_name AS provider_name, p.city AS provider_city, p.user_id AS provider_user_id,
         (SELECT AVG(rating) FROM reviews v WHERE v.provider_id = p.id) AS rating,
         (SELECT COUNT(*) FROM reviews v WHERE v.provider_id = p.id) AS review_count
    FROM offers f JOIN providers p ON p.id = f.provider_id`;

/** Eerste regel van de omschrijving als titel, zodat de klant er maar één veld voor invult. */
const titleOf = (description) => {
  const first = description.split('\n')[0].trim();
  return first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first;
};

export function createRequest(user, src) {
  const description = String(src.omschrijving ?? '').trim().slice(0, 2000);
  if (description.length < 10) throw new ValidationError('Beschrijf in een paar woorden wat je wilt laten maken.');
  const delivery = src.levering === 'shipping' ? 'shipping' : 'pickup';
  // Zoals bij Vinted: de klant geeft de grootte ongeveer aan; de aanbieder bevestigt de pakketmaat in zijn offerte.
  const pkg = delivery === 'shipping' ? (Object.hasOwn(PACKAGES, String(src.pakket)) ? String(src.pakket) : 'klein') : '';
  const city = String(src.plaats ?? '');
  if (!isCity(city)) throw new ValidationError('Kies je plaats, dan vinden we aanbieders in de buurt.');
  const address = delivery === 'shipping' ? String(src.adres ?? '').trim().slice(0, 300) : '';
  if (delivery === 'shipping') checkAddress(address);

  const quantity = Number(src.aantal ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > LIMITS.quantityMax) throw new ValidationError(`Aantal moet tussen 1 en ${LIMITS.quantityMax} liggen.`);
  const purpose = Object.hasOwn(PURPOSES, String(src.doel)) ? String(src.doel) : '';

  let budgetCents = null;
  const budget = String(src.budget ?? '').trim().replace(',', '.');
  if (budget) {
    const n = Number(budget);
    if (!Number.isFinite(n) || n < 1 || n > 10000) throw new ValidationError('Vul bij budget een bedrag in euro\'s in.');
    budgetCents = Math.round(n * 100);
  }
  const brief = parseBrief(src);
  const model = src.model ? get('SELECT id FROM models WHERE token = ?', String(src.model)) : null;
  if (model && src.rechten !== '1') throw new ValidationError('Bevestig dat je dit model mag laten printen.');

  return tx(() => {
    const id = run(
      `INSERT INTO requests (customer_id, title, description, purpose, brief, model_id, quantity, city, delivery, address, budget_cents, package)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      user.id, titleOf(description), description, purpose, JSON.stringify(brief), model?.id ?? null, quantity, city, delivery, address, budgetCents, pkg,
    ).lastInsertRowid;
    if (model) run('UPDATE models SET user_id = ? WHERE id = ? AND user_id IS NULL', user.id, model.id);
    linkAttachments(user.id, tokensFrom(src.foto), { requestId: id });
    return id;
  });
}

/** De aanvraag met de rol van de kijker: 'customer', of 'provider' voor elke aanbieder zolang hij open is. */
export function getRequestFor(user, id) {
  const request = get(`${REQUEST_SQL} WHERE r.id = ?`, id);
  if (!request) return null;
  if (request.customer_id === user.id) return { ...request, role: 'customer' };
  if (!user.provider_id) return null;
  const mine = get('SELECT * FROM offers WHERE request_id = ? AND provider_id = ?', id, user.provider_id);
  // Na sluiting ziet alleen wie een offerte had gedaan de aanvraag nog.
  if (request.status !== 'open' && !mine) return null;
  return { ...request, role: 'provider', myOffer: mine || null };
}

export const requestsOfCustomer = (userId) => all(`${REQUEST_SQL} WHERE r.customer_id = ? AND r.status = 'open' ORDER BY r.id DESC`, userId);

/** Open aanvragen voor een aanbieder, dichtbij eerst; eigen aanvragen niet. */
export function openRequestsFor(provider) {
  return all(`${REQUEST_SQL} WHERE r.status = 'open' AND r.customer_id != ? ORDER BY r.id DESC`, provider.user_id)
    .map((r) => ({
      ...r,
      distanceKm: distanceKm(provider.city, r.city),
      myOffer: get(`SELECT price_cents, status FROM offers WHERE request_id = ? AND provider_id = ?`, r.id, provider.id) || null,
    }))
    .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
}

export const offersOf = (request) =>
  all(`${OFFER_SQL} WHERE f.request_id = ? AND f.status IN ('open', 'accepted') ORDER BY f.price_cents`, request.id)
    .map((f) => ({ ...f, distanceKm: distanceKm(request.city, f.provider_city) }));

function notify(request, providerId, actorId, body) {
  addMessage(ensureConversation(request.customer_id, providerId), null, body, { requestId: request.id, actorId });
}

/** Een aanbieder doet (of wijzigt) zijn offerte: één totaalprijs, levertijd, materiaal en een toelichting. */
export function submitOffer(user, requestId, src) {
  return tx(() => {
    const request = getRequestFor(user, requestId);
    if (!request || request.role !== 'provider') throw new ValidationError('Aanvraag niet gevonden.');
    if (request.status !== 'open') throw new ValidationError('Deze aanvraag is gesloten.');

    const price = Number(String(src.prijs ?? '').replace(/[€\s]/g, '').replace(',', '.'));
    if (!Number.isFinite(price) || price * 100 < MIN_OFFER_CENTS || price > 10000) throw new ValidationError(`De prijs moet minimaal ${money(MIN_OFFER_CENTS)} zijn.`);
    const leadDays = Number(src.levertijd);
    if (!Number.isInteger(leadDays) || leadDays < 1 || leadDays > 60) throw new ValidationError('De levertijd moet tussen 1 en 60 werkdagen liggen.');
    const material = String(src.materiaal);
    if (!Object.hasOwn(MATERIALS, material)) throw new ValidationError('Kies een materiaal.');
    const color = String(src.kleur ?? '').trim().slice(0, 40);
    const message = String(src.bericht ?? '').trim().slice(0, 1000);
    if (message.length < 10) throw new ValidationError('Leg kort uit wat je voor deze prijs doet.');

    const cents = Math.round(price * 100);
    const pkg = request.delivery === 'shipping' ? (Object.hasOwn(PACKAGES, String(src.pakket)) ? String(src.pakket) : request.package || 'klein') : '';
    run(
      `INSERT INTO offers (request_id, provider_id, price_cents, lead_days, material, color, message, package) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (request_id, provider_id) DO UPDATE SET price_cents = excluded.price_cents, lead_days = excluded.lead_days,
         material = excluded.material, color = excluded.color, message = excluded.message, package = excluded.package, status = 'open'`,
      request.id, user.provider_id, cents, leadDays, material, color, message, pkg,
    );
    notify(request, user.provider_id, user.id, `Offerte voor “${request.title}”: ${money(cents)}, klaar in ± ${leadDays} ${leadDays === 1 ? 'werkdag' : 'werkdagen'}`);
  });
}

export function withdrawOffer(user, requestId) {
  const request = getRequestFor(user, requestId);
  if (!request || request.role !== 'provider' || request.myOffer?.status !== 'open') throw new ValidationError('Je hebt hier geen open offerte.');
  run(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`, request.myOffer.id);
  notify(request, user.provider_id, user.id, `Offerte voor “${request.title}” ingetrokken`);
}

export function closeRequest(user, requestId) {
  const request = getRequestFor(user, requestId);
  if (!request || request.role !== 'customer' || request.status !== 'open') throw new ValidationError('Aanvraag niet gevonden.');
  tx(() => {
    run(`UPDATE requests SET status = 'closed' WHERE id = ?`, request.id);
    run(`UPDATE offers SET status = 'declined' WHERE request_id = ? AND status = 'open'`, request.id);
  });
}

/**
 * De klant kiest een offerte. Dat maakt een bestelling met betaling aan; de aanvraag
 * sluit pas als er betaald is (zie orders.payOrder), zodat afhaken niets kapotmaakt.
 * @returns {{ id: number, checkoutUrl: string }}
 */
export function acceptOffer(user, requestId, offerId) {
  return tx(() => {
    const request = getRequestFor(user, requestId);
    if (!request || request.role !== 'customer' || request.status !== 'open') throw new ValidationError('Deze aanvraag is gesloten.');
    const offer = get(`${OFFER_SQL} WHERE f.id = ? AND f.request_id = ? AND f.status = 'open'`, Number(offerId), request.id);
    if (!offer) throw new ValidationError('Deze offerte is niet meer beschikbaar.');

    // Eerdere, nooit betaalde keuze voor deze aanvraag vervalt.
    for (const old of all(`SELECT id FROM orders WHERE request_id = ? AND status = 'awaiting_payment'`, request.id)) {
      run(`UPDATE orders SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ?`, old.id);
      cancelOpenPayments(old.id);
    }

    const feeCents = Math.round((offer.price_cents * config.platformFeePct) / 100);
    // Verzenden komt bovenop de offerte; het label is voor Printllocal, niet voor de aanbieder.
    const shippingCents = request.delivery === 'shipping' ? PACKAGES[offer.package || 'klein'].cents : 0;
    const id = run(
      `INSERT INTO orders (model_id, request_id, customer_id, provider_id, material, color, quality, infill, scale_pct, quantity, purpose, brief,
                           weight_g, print_minutes, material_cents, machine_cents, startup_cents, shipping_cents, total_cents, fee_cents,
                           payout_cents, delivery, address, note, package, rights_confirmed)
       VALUES (?, ?, ?, ?, ?, ?, 'standard', 25, 100, ?, ?, ?, 0, 0, 0, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      request.model_id, request.id, user.id, offer.provider_id, offer.material, offer.color, request.quantity, request.purpose, request.brief,
      offer.price_cents, shippingCents, offer.price_cents + shippingCents, feeCents, offer.price_cents - feeCents, request.delivery, request.address, request.description,
      request.delivery === 'shipping' ? offer.package || 'klein' : '',
    ).lastInsertRowid;
    const payment = createPayment({ id, total_cents: offer.price_cents + shippingCents });
    return { id, offerId: offer.id, ...payment };
  });
}

/** Aangeroepen zodra de bestelling uit een aanvraag is betaald. */
export function settleRequest(order) {
  const request = get(`${REQUEST_SQL} WHERE r.id = ?`, order.request_id);
  if (!request) return;
  const others = all(`SELECT provider_id FROM offers WHERE request_id = ? AND provider_id != ? AND status = 'open'`, request.id, order.provider_id);
  run(`UPDATE requests SET status = 'accepted' WHERE id = ?`, request.id);
  run(`UPDATE offers SET status = CASE WHEN provider_id = ? THEN 'accepted' ELSE 'declined' END WHERE request_id = ? AND status = 'open'`, order.provider_id, request.id);
  // Wie niet gekozen is, hoort dat ook, en wacht niet tevergeefs.
  for (const o of others) notify(request, o.provider_id, null, `${request.customer_name ?? 'De klant'} koos een andere offerte voor “${request.title}”. Bedankt voor je offerte!`);
  copyRequestAttachments(request.id, order.id);
}
