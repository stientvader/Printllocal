import { all } from '../db.js';
import { estimate, price, fits, matchingPurpose, supportShare, packageFor, PACKAGES, MATERIALS, QUALITIES, INFILLS, LIMITS } from '../../shared/estimate.js';
import { factorsFor } from './calibration.js';
import { distanceKm } from '../cities.js';

/** Fout met een melding die we zo aan de gebruiker mogen tonen. */
export class ValidationError extends Error {}

/** Een verzendadres moet een postcode hebben; anders komt het pakket niet aan. */
export function checkAddress(address) {
  if (address.length < 10 || !/\b[1-9][0-9]{3} ?[A-Za-z]{2}\b/.test(address)) {
    throw new ValidationError('Vul je volledige adres in: naam, straat en huisnummer, postcode (bijv. 3511 AB) en plaats.');
  }
}

const intIn = (value, min, max) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Printopties uit een formulier of querystring (Nederlandse veldnamen). */
export function parseOptions(src) {
  const material = String(src.materiaal ?? 'PLA');
  const quality = String(src.kwaliteit ?? 'standard');
  const infill = Number(src.vulling ?? 25);
  const scalePct = intIn(src.schaal ?? 100, LIMITS.scaleMin, LIMITS.scaleMax);
  const quantity = intIn(src.aantal ?? 1, 1, LIMITS.quantityMax);

  if (!Object.hasOwn(MATERIALS, material)) throw new ValidationError('Kies een materiaal.');
  if (!Object.hasOwn(QUALITIES, quality)) throw new ValidationError('Kies een printkwaliteit.');
  if (!INFILLS.some((i) => i.value === infill)) throw new ValidationError('Kies een vulling.');
  if (scalePct === null) throw new ValidationError(`Schaal moet tussen ${LIMITS.scaleMin}% en ${LIMITS.scaleMax}% liggen.`);
  if (quantity === null) throw new ValidationError(`Aantal moet tussen 1 en ${LIMITS.quantityMax} liggen.`);
  // Het doel telt alleen als de instellingen er nog bij passen; anders zijn het eigen instellingen.
  const purpose = matchingPurpose({ material, quality, infill }, String(src.doel ?? '')) === String(src.doel ?? '') ? String(src.doel ?? '') : '';
  return { material, quality, infill, scalePct, quantity, purpose };
}

export const optionsQuery = (o) =>
  new URLSearchParams({ materiaal: o.material, kwaliteit: o.quality, vulling: o.infill, schaal: o.scalePct, aantal: o.quantity, ...(o.purpose ? { doel: o.purpose } : {}) });

export const modelMetrics = (model) => ({
  volume: model.volume_mm3,
  area: model.area_mm2,
  size: [model.size_x, model.size_y, model.size_z],
  support: model.support_mm3 || 0,
});

/** Meting die de browser zelf heeft gedaan; alleen voor de voorlopige prijs. */
export function parseClientMetrics(src) {
  const volume = Number(src?.volume);
  const area = Number(src?.area);
  const size = Array.isArray(src?.size) ? src.size.map(Number) : [];
  const support = Math.max(0, Number(src?.support) || 0);
  const ok = (n) => Number.isFinite(n) && n > 0 && n < 1e12;
  if (!ok(volume) || !ok(area) || size.length !== 3 || !size.every(ok)) throw new ValidationError('Ongeldige meting.');
  return { volume, area, size, support: Math.min(support, 1e12) };
}

export const splitColors = (colors) =>
  String(colors || '').split(',').map((c) => c.trim()).filter(Boolean);

const OFFER_SQL = `
  SELECT p.*, pm.price_per_kg_cents, pm.colors,
         (SELECT AVG(rating) FROM reviews r WHERE r.provider_id = p.id) AS rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.provider_id = p.id) AS review_count,
         (SELECT COUNT(*) FROM orders o WHERE o.provider_id = p.id AND o.status IN ('paid', 'printing')) AS queue
    FROM providers p
    JOIN provider_materials pm ON pm.provider_id = p.id AND pm.material = ?`;

/**
 * Alle aanbieders die dit model met deze opties kunnen printen, elk met hun prijs.
 * Dezelfde functie levert de lijst voor de klant én de controle bij het bestellen
 * (met providerId), zodat getoonde en afgerekende prijs nooit uiteen kunnen lopen.
 */
export function getOffers(metrics, options, { city = '', sort = 'prijs', providerId = null, includePaused = false, delivery = '' } = {}) {
  const est = estimate(metrics, options, factorsFor(options.material, supportShare(metrics) > 0.1));
  const tech = MATERIALS[options.material].tech;
  const totalMinutes = est.minutes * options.quantity;
  const needed = packageFor(est.size, est.weightG * options.quantity, options.quantity);

  let rows = all(OFFER_SQL, options.material).filter((p) => p.available || includePaused);
  // Met een gekozen levering tellen alleen aanbieders mee die dat doen.
  if (delivery === 'pickup') rows = rows.filter((p) => p.offers_pickup);
  if (delivery === 'shipping') rows = rows.filter((p) => p.offers_shipping);
  if (providerId !== null) rows = rows.filter((p) => p.id === providerId);

  const offers = [];
  let tooLarge = 0;
  for (const p of rows) {
    const printers = all('SELECT * FROM printers WHERE provider_id = ? AND technology = ?', p.id, tech)
      .filter((pr) => fits(est.size, [pr.build_x, pr.build_y, pr.build_z]))
      .sort((a, b) => a.build_x * a.build_y * a.build_z - b.build_x * b.build_y * b.build_z);
    if (!printers.length) {
      tooLarge++;
      continue;
    }
    offers.push({
      providerId: p.id,
      providerUserId: p.user_id,
      name: p.display_name,
      city: p.city,
      distanceKm: city ? distanceKm(city, p.city) : null,
      rating: p.rating,
      reviewCount: p.review_count,
      queue: p.queue,
      // Opgegeven levertijd plus een dag per 16 printuren.
      leadDays: p.lead_time_days + Math.floor(totalMinutes / (16 * 60)),
      pickup: !!p.offers_pickup,
      shipping: !!p.offers_shipping && !!needed,
      package: needed,
      shippingFeeCents: needed ? PACKAGES[needed].cents : 0,
      colors: splitColors(p.colors),
      printerName: printers[0].name,
      ...price(est, options.quantity, {
        pricePerKgCents: p.price_per_kg_cents,
        hourlyRateCents: p.hourly_rate_cents,
        startupFeeCents: p.startup_fee_cents,
      }),
    });
  }

  // Wat de klant echt betaalt: bij verzenden komen de verzendkosten erbij.
  for (const o of offers) o.totalCents = o.printCents + (delivery === 'shipping' ? o.shippingFeeCents : 0);

  const far = (o) => o.distanceKm ?? Infinity;
  const by = {
    prijs: (a, b) => a.totalCents - b.totalCents || far(a) - far(b),
    afstand: (a, b) => far(a) - far(b) || a.totalCents - b.totalCents,
    beoordeling: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviewCount - a.reviewCount || a.totalCents - b.totalCents,
  };
  offers.sort(by[sort] || by.prijs);

  return { estimate: est, totalMinutes, totalWeightG: est.weightG * options.quantity, offers, tooLarge, package: needed };
}
