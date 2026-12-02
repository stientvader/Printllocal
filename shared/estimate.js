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
// vertalen dat naar materiaal en instellingen. `why` is het advies in gewone taal.
export const PURPOSES = {
  binnen: { label: 'Decoratie of voor binnen', hint: 'Bakje, figuurtje, houder', material: 'PLA', quality: 'standard', infill: 15, why: 'het strak print, in veel kleuren bestaat en het voordeligst is' },
  stevig: { label: 'Moet tegen een stootje kunnen', hint: 'Onderdeel, haak, tandwiel', material: 'PETG', quality: 'standard', infill: 50, why: 'het sterk en taai is en tegen warmte kan' },
  buiten: { label: 'Voor buiten', hint: 'Zon, regen en vorst', material: 'ASA', quality: 'standard', infill: 25, why: 'het niet verkleurt of verweert in zon en regen' },
  flexibel: { label: 'Moet kunnen buigen', hint: 'Hoesje, dop, rubbertje', material: 'TPU', quality: 'standard', infill: 25, why: 'het rubberachtig is en terugveert' },
  detail: { label: 'Klein met fijne details', hint: 'Miniatuur, sieraad', material: 'RESIN', quality: 'standard', infill: 25, why: 'het veel scherpere details geeft dan filament' },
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

/**
 * @param metrics {volume (mm³), area (mm²), size [x, y, z] (mm)} van het model op 100%
 * @returns per stuk: gewicht (g), printtijd (min) en geschaalde afmetingen (mm)
 */
export function estimate(metrics, { material, quality, infill, scalePct }) {
  const mat = MATERIALS[material];
  const s = scalePct / 100;
  const volume = metrics.volume * s ** 3;
  const area = metrics.area * s ** 2;
  const size = metrics.size.map((d) => d * s);
  const height = size[2];

  let used; // mm³ materiaal
  let seconds;
  if (mat.tech === 'RESIN') {
    used = volume * RESIN_SUPPORT;
    seconds = (height / RESIN_LAYER_MM) * RESIN_LAYER_SECONDS + RESIN_START_SECONDS;
  } else {
    const q = QUALITIES[quality];
    const shell = Math.min(volume, area * SHELL_MM);
    used = (shell + (volume - shell) * (infill / 100)) * WASTE;
    seconds = used / q.flow + (height / q.layer) * FDM_LAYER_SECONDS + FDM_START_SECONDS;
  }

  return {
    weightG: Math.max(0.1, Math.round((used / 1000) * mat.density * 10) / 10),
    minutes: Math.max(1, Math.ceil(seconds / 60)),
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
