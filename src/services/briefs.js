import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { get, all, run, uploadDir } from '../db.js';
import { ValidationError } from './quotes.js';

// De "opdracht" die de klant meegeeft. Alles hierin is optioneel: de klant begint
// met zo weinig mogelijk en vult aan als hij dat wil. De aanbieder krijgt het
// altijd in dezelfde volgorde te zien.

export const LOADS = { licht: 'Licht', gemiddeld: 'Gemiddeld', zwaar: 'Zwaar' };
export const FINISHES = { netjes: 'Gewoon netjes', glad: 'Zo glad mogelijk' };

const today = () => new Date().toISOString().slice(0, 10);

/** Leest de optionele details uit een formulier. Onbekende of lege waarden vallen weg. */
export function parseBrief(src) {
  const brief = {};
  const fit = String(src.past ?? '').trim().slice(0, 200);
  if (fit) brief.fit = fit;
  if (Object.hasOwn(LOADS, String(src.belasting))) brief.load = String(src.belasting);
  if (Object.hasOwn(FINISHES, String(src.afwerking))) brief.finish = String(src.afwerking);
  const deadline = String(src.deadline ?? '');
  if (deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline))) throw new ValidationError('Kies een geldige datum.');
    if (deadline < today()) throw new ValidationError('De datum waarop je het nodig hebt ligt in het verleden.');
    brief.deadline = deadline;
  }
  return brief;
}

export function readBrief(json) {
  try {
    const brief = JSON.parse(json || '{}');
    return brief && typeof brief === 'object' ? brief : {};
  } catch {
    return {};
  }
}

const dayFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** De details als [label, waarde]-regels, voor klant en aanbieder gelijk. */
export function briefRows(brief) {
  return [
    brief.fit ? ['Moet passen', brief.fit] : null,
    brief.load ? ['Belasting', LOADS[brief.load]] : null,
    brief.finish ? ['Afwerking', FINISHES[brief.finish]] : null,
    brief.deadline ? ['Nodig op', dayFmt.format(new Date(`${brief.deadline}T00:00:00Z`))] : null,
  ].filter(Boolean);
}

// ---------------------------------------------------------------- foto's

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PER_ITEM = 4;
const TOKEN = /^[0-9a-f]{32}$/;

/** Bepaalt het type aan de eerste bytes; de bestandsnaam of het opgegeven type vertrouwen we niet. */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const attachmentPath = (token) => path.join(uploadDir, `foto_${token}`);

export async function saveAttachment(userId, buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new ValidationError('Geen foto ontvangen.');
  if (buf.length > MAX_BYTES) throw new ValidationError('Deze foto is te groot (max. 8 MB).');
  const mime = sniff(buf);
  if (!mime) throw new ValidationError('Alleen foto\'s in JPG, PNG of WebP.');
  const token = randomBytes(16).toString('hex');
  await fs.writeFile(attachmentPath(token), buf);
  run('INSERT INTO attachments (token, user_id, mime, size_bytes) VALUES (?, ?, ?, ?)', token, userId, mime, buf.length);
  return token;
}

/** Tokens uit een formulier (één of meer velden met dezelfde naam). */
export const tokensFrom = (value) =>
  [value].flat().map(String).filter((t) => TOKEN.test(t)).slice(0, MAX_PER_ITEM);

/** Koppelt eerder geüploade foto's aan een bestelling of aanvraag; alleen eigen, nog losse foto's. */
export function linkAttachments(userId, tokens, { orderId = null, requestId = null, kind = 'brief' }) {
  for (const token of tokens) {
    run(
      `UPDATE attachments SET order_id = ?, request_id = ?, kind = ?
        WHERE token = ? AND user_id = ? AND order_id IS NULL AND request_id IS NULL`,
      orderId, requestId, kind, token, userId,
    );
  }
}

/** Foto's van een aanvraag gaan mee naar de bestelling die eruit voortkomt. */
export function copyRequestAttachments(requestId, orderId) {
  run('UPDATE attachments SET order_id = ? WHERE request_id = ?', orderId, requestId);
}

export const attachmentsOf = ({ orderId = null, requestId = null }, kind = null) =>
  all(
    `SELECT token, kind, user_id FROM attachments
      WHERE ${orderId ? 'order_id = ?' : 'request_id = ?'} ${kind ? 'AND kind = ?' : ''} ORDER BY id`,
    ...[orderId ?? requestId, ...(kind ? [kind] : [])],
  );

/**
 * Wie mag een foto zien: de uploader, de klant en de (betaalde) aanbieder van de
 * bestelling, een beheerder bij een geschil, en bij een open aanvraag elke aanbieder
 * (die moet kunnen offreren).
 */
export function attachmentFor(user, token) {
  if (!TOKEN.test(String(token))) return null;
  const att = get('SELECT * FROM attachments WHERE token = ?', token);
  if (!att) return null;
  if (att.user_id === user.id) return att;
  if (att.order_id) {
    const order = get(
      `SELECT o.customer_id, o.paid_at, p.user_id AS provider_user_id FROM orders o JOIN providers p ON p.id = o.provider_id WHERE o.id = ?`,
      att.order_id,
    );
    if (order && (order.customer_id === user.id || (order.provider_user_id === user.id && order.paid_at))) return att;
    if (order && user.is_admin && get('SELECT 1 FROM disputes WHERE order_id = ?', att.order_id)) return att;
  }
  if (att.request_id) {
    const request = get('SELECT customer_id, status FROM requests WHERE id = ?', att.request_id);
    if (request && (request.customer_id === user.id || (request.status === 'open' && user.provider_id))) return att;
  }
  return null;
}
