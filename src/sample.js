// Genereert een voorbeeldmodel (tandwiel) als binaire STL, zodat bezoekers de
// upload kunnen proberen zonder zelf een bestand bij de hand te hebben.

const TEETH = 16;
const ROOT_R = 22;
const TIP_R = 27;
const HOLE_R = 5;
const HEIGHT = 8;

function profile() {
  const outer = [];
  const inner = [];
  // Vier punten per tand: voet, top, top, voet.
  const steps = [[0, ROOT_R], [0.2, TIP_R], [0.5, TIP_R], [0.7, ROOT_R]];
  for (let t = 0; t < TEETH; t++) {
    for (const [f, r] of steps) {
      const angle = ((t + f) / TEETH) * 2 * Math.PI;
      outer.push([r * Math.cos(angle), r * Math.sin(angle)]);
      inner.push([HOLE_R * Math.cos(angle), HOLE_R * Math.sin(angle)]);
    }
  }
  return { outer, inner };
}

function shoelace(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** Exact volume in mm³, om de meting in de tests tegen te controleren. */
export function sampleVolume() {
  const { outer, inner } = profile();
  return (shoelace(outer) - shoelace(inner)) * HEIGHT;
}

export const SAMPLE_FILENAME = 'tandwiel.stl';

let cached;
export function sampleStl() {
  if (cached) return cached;
  const { outer, inner } = profile();
  const n = outer.length;
  const tris = [];
  const at = ([x, y], z) => [x, y, z];

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const o0 = at(outer[i], 0), o1 = at(outer[j], 0), o1h = at(outer[j], HEIGHT), o0h = at(outer[i], HEIGHT);
    const i0 = at(inner[i], 0), i1 = at(inner[j], 0), i1h = at(inner[j], HEIGHT), i0h = at(inner[i], HEIGHT);
    tris.push([o0, o1, o1h], [o0, o1h, o0h]); // buitenwand
    tris.push([i0, i1h, i1], [i0, i0h, i1h]); // wand van het asgat
    tris.push([o0h, o1h, i1h], [o0h, i1h, i0h]); // bovenkant
    tris.push([o0, i1, o1], [o0, i0, i1]); // onderkant
  }

  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write('Printllocal voorbeeldmodel', 0, 'ascii');
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const tri of tris) {
    o += 12; // normaal laten we op nul; lezers rekenen hem zelf uit
    for (const v of tri) for (const c of v) o = buf.writeFloatLE(c, o);
    o += 2;
  }
  cached = buf;
  return buf;
}
