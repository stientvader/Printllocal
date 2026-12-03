// Schatting van gewicht en printtijd, en de prijsformule.
// Eén bron van waarheid voor server en browser.
//
// Het is een schatting, geen slicer: we kennen de oriëntatie, supports en
// printerinstellingen niet. De constanten hieronder zijn vuistregels voor een
// gemiddelde hobby-FDM-printer (0,4 mm nozzle) en nog niet tegen echte
// slicer-uitvoer gekalibreerd; stel ze bij zodra er echte opdrachten zijn.

export const MATERIALS = {
  PLA: { label: 'PLA', tech: 'FDM', density: 1.24, hint: 'Standaard, veel kleuren' },
  PETG: { label: 'PETG', tech: 'FDM', density: 1.27, hint: 'Sterker, hittebestendig' },
  ABS: { label: 'ABS', tech: 'FDM', density: 1.04, hint: 'Taai, technisch' },
  ASA: { label: 'ASA', tech: 'FDM', density: 1.07, hint: 'UV-bestendig, voor buiten' },
  TPU: { label: 'TPU', tech: 'FDM', density: 1.21, hint: 'Flexibel, rubberachtig' },
  RESIN: { label: 'Resin', tech: 'RESIN', density: 1.12, hint: 'Zeer fijne details' },
};

// Voor wie niets van 3D-printen weet: de klant kiest waar het voor is, wij
// vertalen dat naar materiaal en instellingen. `why` is de reden in gewone taal.
export const PURPOSES = {
  binnen: { label: 'Voor binnen', hint: 'Decoratie, bakje, houder', material: 'PLA', quality: 'standard', infill: 15, why: 'strak, veel kleuren en het voordeligst' },
  stevig: { label: 'Moet stevig zijn', hint: 'Onderdeel, haak, tandwiel', material: 'PETG', quality: 'standard', infill: 50, why: 'sterk, taai en bestand tegen warmte' },
  buiten: { label: 'Voor buiten', hint: 'Zon, regen, vorst', material: 'ASA', quality: 'standard', infill: 25, why: 'verkleurt en verweert niet in zon en regen' },
  flexibel: { label: 'Moet buigen', hint: 'Hoesje, dop, rubbertje', material: 'TPU', quality: 'standard', infill: 25, why: 'rubberachtig en veert terug' },
  detail: { label: 'Fijne details', hint: 'Miniatuur, sieraad', material: 'RESIN', quality: 'standard', infill: 25, why: 'veel scherpere details dan gewoon printen' },
};

/** Het doel waarvan de instellingen precies overeenkomen, of '' bij eigen instellingen. */
export function matchingPurpose({ material, quality, infill }, preferred = '') {
  const fitsPreset = (p) => p.material === material && (MATERIALS[material].tech === 'RESIN' || (p.quality === quality && p.infill === Number(infill)));
  if (PURPOSES[preferred] && fitsPreset(PURPOSES[preferred])) return preferred;
  return Object.keys(PURPOSES).find((key) => fitsPreset(PURPOSES[key])) || '';
}

// flow = gemiddeld werkelijk geëxtrudeerd volume in mm³/s, inclusief verplaatsen
// en versnellen. Dat ligt ver onder het maximum van de printer.
export const QUALITIES = {
  draft: { label: 'Snel', layer: 0.28, flow: 3.8 },
  standard: { label: 'Standaard', layer: 0.2, flow: 2.5 },
  fine: { label: 'Fijn', layer: 0.12, flow: 1.5 },
};

export const INFILLS = [
  { value: 15, label: 'Licht' },
  { value: 25, label: 'Standaard' },
  { value: 50, label: 'Stevig' },
  { value: 100, label: 'Massief' },
];

export const TECH_LABELS = { FDM: 'FDM (filament)', RESIN: 'Resin (SLA)' };

export const LIMITS = { scaleMin: 10, scaleMax: 1000, quantityMax: 100 };

const SHELL_MM = 0.85; // effectieve wanddikte (wanden + boven/onder)
const WASTE = 1.05; // skirt, purge, wat support
const FDM_LAYER_SECONDS = 2.5; // laagwissel, z-hop
const FDM_START_SECONDS = 300; // opwarmen, kalibreren
const RESIN_LAYER_MM = 0.05;
const RESIN_LAYER_SECONDS = 9;
const RESIN_START_SECONDS = 600;
const RESIN_SUPPORT = 1.15;
// Steun is luchtig geprint: zo'n 12% van de ruimte onder overhangen wordt materiaal.
const SUPPORT_DENSITY = 0.12;

/** Een model heeft 'veel steun' als de steun meer dan 10% van het printmateriaal is. */
export const supportShare = (metrics) => ((metrics.support || 0) * SUPPORT_DENSITY) / Math.max(1, metrics.volume * 0.5);

/**
 * @param metrics {volume (mm³), area (mm²), size [x, y, z] (mm), support (mm³)} van het model op 100%
 * @param factors correctie uit echte slicerwaarden (zie src/services/calibration.js); 1 = geen correctie
 * @returns per stuk: gewicht (g), printtijd (min) en geschaalde afmetingen (mm)
 */
export function estimate(metrics, { material, quality, infill, scalePct }, factors = { weight: 1, time: 1 }) {
  const mat = MATERIALS[material];
  const s = scalePct / 100;
  const volume = metrics.volume * s ** 3;
  const area = metrics.area * s ** 2;
  const size = metrics.size.map((d) => d * s);
  const height = size[2];
  const support = (metrics.support || 0) * s ** 3 * SUPPORT_DENSITY;

  let used; // mm³ materiaal
  let seconds;
  if (mat.tech === 'RESIN') {
    used = volume * RESIN_SUPPORT;
    seconds = (height / RESIN_LAYER_MM) * RESIN_LAYER_SECONDS + RESIN_START_SECONDS;
  } else {
    const q = QUALITIES[quality];
    const shell = Math.min(volume, area * SHELL_MM);
    used = (shell + (volume - shell) * (infill / 100) + support) * WASTE;
    seconds = used / q.flow + (height / q.layer) * FDM_LAYER_SECONDS + FDM_START_SECONDS;
  }

  return {
    weightG: Math.max(0.1, Math.round((used / 1000) * mat.density * factors.weight * 10) / 10),
    minutes: Math.max(1, Math.ceil((seconds / 60) * factors.time)),
    size,
  };
}

/** Prijs in centen voor `quantity` stuks bij de tarieven van één aanbieder. */
export function price(est, quantity, rates) {
  const materialCents = Math.round((est.weightG * quantity * rates.pricePerKgCents) / 1000);
  const machineCents = Math.round(((est.minutes * quantity) / 60) * rates.hourlyRateCents);
  const startupCents = rates.startupFeeCents;
  return { materialCents, machineCents, startupCents, printCents: materialCents + machineCents + startupCents };
}

/** Past het model (in elke rechte oriëntatie) in het bouwvolume? */
export function fits(size, build) {
  const a = [...size].sort((x, y) => y - x);
  const b = [...build].sort((x, y) => y - x);
  return a.every((d, i) => d <= b[i]);
}

// Verzenden zoals bij Vinted: je kiest een pakketmaat, elke maat heeft een vaste prijs.
// Printllocal koopt het label; de aanbieder pakt in en brengt het weg. Bij een bestelling met
// 3D-bestand stelt de app de kleinste maat voor waar de print in past; kleiner kiezen kan niet.
// Prijzen = label (MyParcel/Sendcloud) + piektoeslag + verpakking, incl. btw, afgerond
// (onderzoek december 2026, zie docs/onderzoek-verzenden.md). "Groot" is een aanname.
export const PACKAGES = {
  klein: { label: 'Klein', hint: 'Past door de brievenbus. Bijv. sleutelhanger, knopje, plaatje.', max: [330, 230, 20], maxG: 1000, cents: 595 },
  middel: { label: 'Middel', hint: 'Tot een schoenendoos. Bijv. bakje, houder, beeldje.', max: [400, 300, 200], maxG: 5000, cents: 995 },
  groot: { label: 'Groot', hint: 'Tot een verhuisdoos. Bijv. lampenkap, groot onderdeel.', max: [950, 450, 450], maxG: 20000, cents: 1495 },
};
export const PACKAGE_ORDER = ['klein', 'middel', 'groot'];

/**
 * De kleinste pakketmaat waar de print (gesorteerd L ≥ B ≥ H, met verpakking) in past.
 * Bij meer stuks stapelen we in de hoogte. Zonder maten (bv. een idee zonder bestand) is dat 'klein'.
 * @returns 'klein', 'middel', 'groot' of null (te groot: alleen ophalen)
 */
export function packageFor(size, weightG, quantity = 1) {
  if (!size) return 'klein';
  const [l, b, h] = [...size].sort((x, y) => y - x);
  const dims = [l, b, Math.min(h * quantity, l)].sort((x, y) => y - x);
  return PACKAGE_ORDER.find((key) => {
    const p = PACKAGES[key];
    const margin = key === 'klein' ? 0 : 50; // doos en vulmateriaal
    return dims.every((d, i) => d + margin <= p.max[i]) && (key !== 'klein' || h * quantity <= p.max[2]) && weightG + (key === 'klein' ? 50 : 300) <= p.maxG;
  }) || null;
}

/** Mag deze maat voor een print die minimaal `needed` nodig heeft? */
export const packageFits = (chosen, needed) =>
  !!needed && PACKAGE_ORDER.indexOf(chosen) >= PACKAGE_ORDER.indexOf(needed);
