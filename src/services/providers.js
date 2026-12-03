import { get, all } from '../db.js';
import { MATERIALS } from '../../shared/estimate.js';

const PROVIDER_SQL = `
  SELECT p.*,
         (SELECT AVG(rating) FROM reviews r WHERE r.provider_id = p.id) AS rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.provider_id = p.id) AS review_count,
         (SELECT COUNT(*) FROM orders o WHERE o.provider_id = p.id AND o.status = 'completed') AS completed_count,
         (SELECT GROUP_CONCAT(material) FROM provider_materials pm WHERE pm.provider_id = p.id) AS material_keys,
         (SELECT COUNT(*) FROM printers pr WHERE pr.provider_id = p.id) AS printer_count
    FROM providers p`;

const decorate = (p) => ({
  ...p,
  materials: String(p.material_keys || '').split(',').filter((k) => MATERIALS[k]).map((k) => MATERIALS[k].label),
});

/** Alleen profielen die compleet genoeg zijn om opdrachten te krijgen. */
export function listProviders({ material = '', limit = 100 } = {}) {
  return all(`${PROVIDER_SQL} ORDER BY p.available DESC, rating DESC, review_count DESC, p.id`)
    .filter((p) => p.printer_count > 0 && p.material_keys && p.rates_confirmed)
    // Op pauze blijft een bekende printer zichtbaar; wie nog nooit aan stond, nog niet.
    .filter((p) => p.available || p.completed_count > 0)
    .filter((p) => !material || p.material_keys.split(',').includes(material))
    .slice(0, limit)
    .map(decorate);
}

export function getProvider(id) {
  const p = get(`${PROVIDER_SQL} WHERE p.id = ?`, id);
  return p ? decorate(p) : null;
}

export const printersOf = (providerId) => all('SELECT * FROM printers WHERE provider_id = ? ORDER BY id', providerId);

export const materialsOf = (providerId) =>
  all('SELECT * FROM provider_materials WHERE provider_id = ? ORDER BY id', providerId);

export const reviewsOf = (providerId, limit = 20) =>
  all(
    `SELECT r.*, u.name AS customer_name FROM reviews r JOIN users u ON u.id = r.customer_id
      WHERE r.provider_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT ?`,
    providerId, limit,
  );
