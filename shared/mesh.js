// Leest STL (binair en ASCII) en OBJ en meet volume, oppervlak en afmetingen.
// Dit bestand draait ongewijzigd in de browser (directe prijs, nog vóór de upload
// klaar is) en op de server (de meting waar de bestelling op gebaseerd wordt).
// Eenheid: millimeters, zoals gebruikelijk bij STL.

export class MeshError extends Error {}

const MAX_TRIANGLES = 5_000_000;
const MAX_SIZE_MM = 10_000;

export function analyzeMesh(input, filename) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const format = String(filename).toLowerCase().split('.').pop();

  let positions;
  if (format === 'stl') positions = parseStl(bytes);
  else if (format === 'obj') positions = parseObj(bytes);
  else throw new MeshError('Alleen STL- en OBJ-bestanden worden ondersteund.');

  const triangles = positions.length / 9;
  if (triangles < 4) throw new MeshError('Dit bestand bevat geen bruikbaar 3D-model.');
  if (triangles > MAX_TRIANGLES) throw new MeshError('Dit model heeft te veel driehoeken om te verwerken.');

  return { format, triangles, positions, ...measure(positions) };
}

// ---------------------------------------------------------------- STL

function parseStl(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declared = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  const sizeMatches = bytes.length >= 84 && 84 + declared * 50 === bytes.length;

  // Binaire bestanden beginnen soms óók met "solid"; de bestandsgrootte is leidend.
  if (!sizeMatches && startsWithSolid(bytes)) {
    const ascii = parseAsciiStl(bytes);
    if (ascii.length) return ascii;
  }
  if (bytes.length < 84) throw new MeshError('Dit STL-bestand is leeg of beschadigd.');

  const count = Math.min(declared, Math.floor((bytes.length - 84) / 50));
  if (count > MAX_TRIANGLES) throw new MeshError('Dit model heeft te veel driehoeken om te verwerken.');

  const out = new Float32Array(count * 9);
  for (let t = 0, o = 0; t < count; t++) {
    const base = 84 + t * 50 + 12; // sla de normaal (12 bytes) over
    for (let k = 0; k < 9; k++) out[o++] = view.getFloat32(base + k * 4, true);
  }
  return out;
}

function startsWithSolid(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 64)));
  return head.trimStart().toLowerCase().startsWith('solid');
}

function parseAsciiStl(bytes) {
  const text = new TextDecoder().decode(bytes);
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  const nums = [];
  for (let m; (m = re.exec(text)); ) nums.push(+m[1], +m[2], +m[3]);
  nums.length -= nums.length % 9;
  return Float32Array.from(nums);
}

// ---------------------------------------------------------------- OBJ

function parseObj(bytes) {
  const text = new TextDecoder().decode(bytes);
  const verts = [];
  const out = [];
  let start = 0;

  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = text.length;
    const c0 = text.charCodeAt(start);
    const c1 = text.charCodeAt(start + 1);
    const spaced = c1 === 32 || c1 === 9;

    if (c0 === 118 /* v */ && spaced) {
      const p = text.slice(start + 2, end).trim().split(/\s+/);
      verts.push(+p[0], +p[1], +p[2]);
    } else if (c0 === 102 /* f */ && spaced) {
      // "f 1/2/3 4/5/6 ..." — alleen de vertex-index telt; negatief = relatief.
      const idx = text
        .slice(start + 2, end)
        .trim()
        .split(/\s+/)
        .map((token) => {
          const i = parseInt(token, 10);
          return i < 0 ? verts.length / 3 + i : i - 1;
        });
      for (let k = 1; k + 1 < idx.length; k++) {
        for (const i of [idx[0], idx[k], idx[k + 1]]) {
          out.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]);
        }
      }
      if (out.length / 9 > MAX_TRIANGLES) break;
    }
    start = end + 1;
  }
  return Float32Array.from(out);
}

// ---------------------------------------------------------------- meten

/** Meet een model dat al als driehoeken in het geheugen staat (bv. uit de configurator). */
export const measurePositions = (positions) => measure(positions);

function measure(p) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  // Reken ten opzichte van het eerste punt; dat houdt de som numeriek stabiel
  // voor modellen die ver van de oorsprong staan.
  const ox = p[0], oy = p[1], oz = p[2];
  let volume = 0;
  let area = 0;
  // Overhang: vlakken die steiler dan 45° naar beneden wijzen hebben steun nodig. We weten pas
  // aan het eind of de driehoeken naar buiten of naar binnen gedraaid zijn (teken van het
  // volume), dus houden we beide richtingen bij: som van (projectie-oppervlak) en (oppervlak × hoogte).
  const SIN45 = Math.SQRT1_2;
  let downA = 0, downAZ = 0, upA = 0, upAZ = 0;

  for (let i = 0; i < p.length; i += 9) {
    for (let k = 0; k < 9; k++) {
      const v = p[i + k];
      const axis = k % 3;
      if (v < min[axis]) min[axis] = v;
      if (v > max[axis]) max[axis] = v;
    }
    const ax = p[i] - ox, ay = p[i + 1] - oy, az = p[i + 2] - oz;
    const bx = p[i + 3] - ox, by = p[i + 4] - oy, bz = p[i + 5] - oz;
    const cx = p[i + 6] - ox, cy = p[i + 7] - oy, cz = p[i + 8] - oz;

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    area += len / 2;
    if (len > 0) {
      const proj = Math.abs(nz) / 2; // oppervlak van de driehoek gezien van onderen
      const zc = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      if (nz / len < -SIN45) { downA += proj; downAZ += proj * zc; }
      else if (nz / len > SIN45) { upA += proj; upAZ += proj * zc; }
    }

    // Volume als som van getekende tetraëders (oorsprong – a – b – c).
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }

  // Bij naar buiten gedraaide driehoeken (positief volume) wijzen de overhangen omlaag.
  const support = volume >= 0 ? downAZ - min[2] * downA : upAZ - min[2] * upA;
  volume = Math.abs(volume);
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const largest = Math.max(...size);

  if (![volume, area, ...size].every(Number.isFinite) || largest > MAX_SIZE_MM) {
    throw new MeshError('Dit bestand kan niet als 3D-model worden gelezen.');
  }
  if (largest < 1) {
    throw new MeshError('Dit model is kleiner dan 1 mm. Is het in meters of inches getekend? Exporteer het in millimeters.');
  }
  if (volume < 1) {
    throw new MeshError('Dit model heeft geen volume. Controleer of het een gesloten (waterdicht) model is.');
  }
  // support: ruimte (mm³) tussen de bouwplaat en de overhangen; daar komt steunmateriaal.
  return { volume, area, size, min, support: Math.max(0, support) };
}
