import { get, all, run } from '../db.js';
import { estimate, supportShare, MATERIALS } from '../../shared/estimate.js';
import { ValidationError } from './quotes.js';

// Zelflerend prijsmodel.
//
// De app schat gewicht en printtijd uit het 3D-model. Bij een vaste prijs draagt de
// aanbieder het risico als die schatting te laag is, dus leren we van wat aanbieders in
// hun slicer zien. Per meting nemen we de verhouding echt / geschat (in logaritmen, zodat
// 2× te hoog en 2× te laag even zwaar tellen). Daaruit volgt een correctiefactor per groep:
//
//   alles  →  per materiaal  →  per materiaal met of zonder veel steun
//
// Elke groep begint bij de factor van de groep erboven en schuift pas op naarmate er meer
// metingen zijn (K "denkbeeldige" metingen trekken naar de bovenliggende factor). Zo springt
// het model niet op één rare meting, maar leert het wel bij elke opdracht.

const K = 8; // hoe sterk een groep met weinig metingen naar zijn bovenliggende groep getrokken wordt
// Per materiaal trekken we harder naar het geheel: met een handvol metingen zou anders toeval
// beslissen dat bijvoorbeeld PETG goedkoper wordt dan PLA, terwijl de prijs per kilo hoger is.
const K_GROUP = 20;
const WINDOW = 300; // alleen de meest recente metingen tellen: printers en slicers veranderen
const OUTLIER = Math.log(3); // een meting die meer dan 3× afwijkt is vrijwel zeker een tikfout
const CLAMP = [0.5, 2.5];

let cache = null;

const shrink = (logs, parent, k = K) => {
  const sum = logs.reduce((t, l) => t + (l - parent), 0);
  return parent + sum / (logs.length + k);
};
const clamp = (f) => Math.min(CLAMP[1], Math.max(CLAMP[0], f));

function build() {
  const rows = all(`SELECT * FROM calibration_samples ORDER BY id DESC LIMIT ${WINDOW}`).map((r) => ({
    ...r,
    w: Math.log(r.act_weight_g / r.est_weight_g),
    t: Math.log(r.act_minutes / r.est_minutes),
  }));
  const groups = new Map();
  const fit = (subset, parent, k = K_GROUP) => ({
    n: subset.length,
    w: shrink(subset.filter((r) => Math.abs(r.w) < OUTLIER).map((r) => r.w), parent.w, k),
    t: shrink(subset.filter((r) => Math.abs(r.t) < OUTLIER).map((r) => r.t), parent.t, k),
  });
  const root = fit(rows, { w: 0, t: 0 }, K);
  groups.set('*', root);
  for (const material of Object.keys(MATERIALS)) {
    const mat = fit(rows.filter((r) => r.material === material), root);
    groups.set(material, mat);
    for (const sup of [0, 1]) groups.set(`${material}:${sup}`, fit(rows.filter((r) => r.material === material && r.has_support === sup), mat));
  }
  return groups;
}

/** De correctiefactoren voor een schatting. */
export function factorsFor(material, hasSupport) {
  cache ??= build();
  const g = cache.get(`${material}:${hasSupport ? 1 : 0}`) || cache.get('*');
  return { weight: clamp(Math.exp(g.w)), time: clamp(Math.exp(g.t)) };
}

/** Voor de beheerpagina: per groep het aantal metingen en de factoren. */
export function calibrationReport() {
  cache ??= build();
  const out = [];
  const row = (key, label) => {
    const g = cache.get(key);
    if (g.n) out.push({ label, n: g.n, weight: clamp(Math.exp(g.w)), time: clamp(Math.exp(g.t)) });
  };
  row('*', 'Alle opdrachten');
  for (const [key, m] of Object.entries(MATERIALS)) {
    row(`${key}:0`, `${m.label} · weinig steun`);
    row(`${key}:1`, `${m.label} · veel steun`);
  }
  return out;
}

const parseMinutes = (hours, minutes) => {
  const h = Number(String(hours ?? '').replace(',', '.')) || 0;
  const m = Number(minutes ?? 0) || 0;
  return h * 60 + m;
};

/**
 * De aanbieder geeft door wat zijn slicer zegt (voor alle stuks samen). We vergelijken met
 * de schatting zónder correctie, anders zou het model zichzelf napraten.
 * @returns true als er een meting is opgeslagen
 */
export function recordSlicer(order, src, { required = false } = {}) {
  const grams = Number(String(src.slicer_gram ?? '').replace(',', '.'));
  const minutes = parseMinutes(src.slicer_uur, src.slicer_min);
  const given = String(src.slicer_gram ?? '').trim() !== '' || minutes > 0;
  if (!given) {
    if (required) throw new ValidationError('Vul het gewicht en de printtijd uit je slicer in.');
    return false;
  }
  if (!Number.isFinite(grams) || grams <= 0 || grams > 20000 || minutes <= 0 || minutes > 60 * 24 * 14) {
    throw new ValidationError('Vul het gewicht in gram en de printtijd in uren en minuten in, zoals je slicer ze geeft.');
  }
  const model = order.model_id && get('SELECT * FROM models WHERE id = ?', order.model_id);
  if (!model || order.request_id) return false; // zonder eigen schatting valt er niets te leren

  const metrics = { volume: model.volume_mm3, area: model.area_mm2, size: [model.size_x, model.size_y, model.size_z], support: model.support_mm3 || 0 };
  const raw = estimate(metrics, { material: order.material, quality: order.quality, infill: order.infill, scalePct: order.scale_pct });
  run(
    `INSERT INTO calibration_samples (order_id, provider_id, material, has_support, est_weight_g, act_weight_g, est_minutes, act_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (order_id) DO UPDATE SET act_weight_g = excluded.act_weight_g, act_minutes = excluded.act_minutes`,
    order.id, order.provider_id, order.material, supportShare(metrics) > 0.1 ? 1 : 0,
    raw.weightG * order.quantity, grams, raw.minutes * order.quantity, minutes,
  );
  cache = null;
  return true;
}

export const sampleFor = (orderId) => get('SELECT * FROM calibration_samples WHERE order_id = ?', orderId);

/** Voor tests: de opgebouwde factoren vergeten. */
export const resetCalibrationCache = () => {
  cache = null;
};
