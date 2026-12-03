// Configurator: eenvoudige onderdelen die je met een paar maten zelf samenstelt.
// Elk sjabloon maakt een gesloten 3D-model (driehoeken, 9 getallen per driehoek, in mm,
// naar buiten gericht). Draait in de browser (voorbeeld en upload) en in de tests.

const SEG = 96; // stukjes per cirkel

const circle = (r, n = SEG) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [r * Math.cos(a), r * Math.sin(a)];
});

/** Rechthoek met afgeronde hoeken, tegen de klok in, met een vast aantal punten per hoek. */
function roundedRect(w, d, r, perCorner = 10) {
  r = Math.max(0.01, Math.min(r, w / 2 - 0.01, d / 2 - 0.01));
  const pts = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 90], [-w / 2 + r, -d / 2 + r, 180], [w / 2 - r, -d / 2 + r, 270]];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i < perCorner; i++) {
      const a = ((start + (90 * i) / (perCorner - 1)) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

class Mesh {
  out = [];
  tri(a, b, c) {
    this.out.push(...a, ...b, ...c);
  }
  /** Wand tussen twee hoogtes langs een gesloten lus; outward = true voor een buitenwand. */
  wall(loop, z0, z1, outward = true) {
    for (let i = 0; i < loop.length; i++) {
      const [x0, y0] = loop[i];
      const [x1, y1] = loop[(i + 1) % loop.length];
      const a = [x0, y0, z0], b = [x1, y1, z0], c = [x1, y1, z1], d = [x0, y0, z1];
      if (outward) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, c, b); this.tri(a, d, c); }
    }
  }
  /** Ring tussen twee lussen met evenveel punten (buiten, binnen) op één hoogte. */
  annulus(outer, inner, z, up = true) {
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      const o0 = [...outer[i], z], o1 = [...outer[j], z], i0 = [...inner[i], z], i1 = [...inner[j], z];
      if (up) { this.tri(o0, o1, i1); this.tri(o0, i1, i0); } else { this.tri(o0, i1, o1); this.tri(o0, i0, i1); }
    }
  }
  /**
   * Gevulde veelhoek op één hoogte. Een bolle veelhoek vullen we vanuit het midden, zodat elke
   * rand precies aansluit op de wand (ook bij punten op een rechte lijn); anders oor-afknippen.
   */
  cap(poly, z, up = true) {
    if (isConvex(poly)) {
      const c = [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length, z];
      for (let i = 0; i < poly.length; i++) {
        const a = [...poly[i], z], b = [...poly[(i + 1) % poly.length], z];
        if (up) this.tri(c, a, b); else this.tri(c, b, a);
      }
      return;
    }
    for (const [a, b, c] of triangulate(poly)) {
      const pa = [...poly[a], z], pb = [...poly[b], z], pc = [...poly[c], z];
      if (up) this.tri(pa, pb, pc); else this.tri(pa, pc, pb);
    }
  }
  done() {
    return Float32Array.from(this.out);
  }
}

function isConvex(poly) {
  for (let i = 0; i < poly.length; i++) {
    const [a, b, c] = [poly[i], poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < -1e-9) return false;
  }
  return true;
}

/** Oor-afknippen: verdeelt een enkelvoudige veelhoek (tegen de klok in) in driehoeken. */
export function triangulate(poly) {
  const idx = poly.map((_, i) => i);
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const [a, b, c] = [poly[i0], poly[i1], poly[i2]];
      const turn = cross(a, b, c);
      if (Math.abs(turn) < 1e-9) { idx.splice(k, 1); clipped = true; break; } // punt op een rechte lijn: weglaten
      if (turn < 0) continue; // geen bolle hoek
      if (idx.some((j) => j !== i0 && j !== i1 && j !== i2 && inside(poly[j], a, b, c))) continue;
      tris.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push(idx);
  return tris;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, Number.isFinite(+v) ? +v : min));

// ---------------------------------------------------------------- sjablonen

export const TEMPLATES = {
  knop: {
    label: 'Knop',
    hint: 'Draaiknop voor vaatwasser, fornuis of kast',
    purpose: 'stevig',
    params: {
      diameter: { label: 'Diameter', min: 15, max: 80, value: 30 },
      hoogte: { label: 'Hoogte', min: 8, max: 40, value: 15 },
      gat: { label: 'Asgat (diameter)', min: 2, max: 20, value: 6 },
      diepte: { label: 'Diepte asgat', min: 3, max: 38, value: 10 },
      plat: { label: 'Platte kant van het asje', min: 0, max: 5, value: 1, step: 0.1, hint: '0 = rond asje; bij een D-vormig asje: hoeveel mm er van de cirkel af is' },
    },
    build(p) {
      const R = clamp(p.diameter, 15, 80) / 2;
      const H = clamp(p.hoogte, 8, 40);
      const r = Math.min(clamp(p.gat, 2, 20) / 2, R - 2);
      const depth = Math.min(clamp(p.diepte, 3, 38), H - 2);
      const flat = Math.min(clamp(p.plat, 0, 5), r - 0.5);
      const outer = circle(R);
      // Het gat volgt dezelfde hoeken als de buitenkant; een platte kant knipt de cirkel af.
      const hole = circle(r).map(([x, y]) => [Math.min(x, r - flat), y]);
      const m = new Mesh();
      m.wall(outer, 0, H, true);
      m.cap(outer, H, true);
      m.annulus(outer, hole, 0, false);
      m.wall(hole, 0, depth, false);
      m.cap(hole, depth, false);
      return m.done();
    },
  },
  ring: {
    label: 'Afstandsring',
    hint: 'Bus, ring of opvulstuk rond een as of schroef',
    purpose: 'stevig',
    params: {
      buiten: { label: 'Buitendiameter', min: 5, max: 150, value: 20 },
      binnen: { label: 'Binnendiameter', min: 1, max: 146, value: 8 },
      hoogte: { label: 'Hoogte', min: 1, max: 100, value: 10 },
    },
    build(p) {
      const R = clamp(p.buiten, 5, 150) / 2;
      const r = Math.min(clamp(p.binnen, 1, 146) / 2, R - 1);
      const H = clamp(p.hoogte, 1, 100);
      const outer = circle(R), inner = circle(r);
      const m = new Mesh();
      m.wall(outer, 0, H, true);
      m.wall(inner, 0, H, false);
      m.annulus(outer, inner, H, true);
      m.annulus(outer, inner, 0, false);
      return m.done();
    },
  },
  doosje: {
    label: 'Bakje',
    hint: 'Open bakje voor de la, het bureau of de schuur',
    purpose: 'binnen',
    params: {
      breedte: { label: 'Breedte', min: 20, max: 250, value: 80 },
      diepte: { label: 'Diepte', min: 20, max: 250, value: 60 },
      hoogte: { label: 'Hoogte', min: 10, max: 150, value: 40 },
      wand: { label: 'Wanddikte', min: 1.2, max: 5, value: 2, step: 0.1 },
      hoek: { label: 'Ronding hoeken', min: 0, max: 20, value: 6 },
    },
    build(p) {
      const W = clamp(p.breedte, 20, 250), D = clamp(p.diepte, 20, 250), H = clamp(p.hoogte, 10, 150);
      const t = Math.min(clamp(p.wand, 1.2, 5), W / 4, D / 4, H / 2);
      const r = clamp(p.hoek, 0, 20);
      const outer = roundedRect(W, D, Math.max(r, 0.5));
      const inner = roundedRect(W - 2 * t, D - 2 * t, Math.max(r - t, 0.3));
      const m = new Mesh();
      m.wall(outer, 0, H, true);
      m.cap(outer, 0, false);
      m.annulus(outer, inner, H, true);
      m.wall(inner, t, H, false);
      m.cap(inner, t, true);
      return m.done();
    },
  },
  haak: {
    label: 'Wandhaak',
    hint: 'Haakje voor jassen, gereedschap of kabels',
    purpose: 'stevig',
    params: {
      uitsteek: { label: 'Hoe ver steekt hij uit', min: 15, max: 120, value: 40 },
      plaat: { label: 'Hoogte achterplaat', min: 20, max: 150, value: 60 },
      lip: { label: 'Hoogte opstaande rand', min: 5, max: 60, value: 15 },
      dikte: { label: 'Dikte', min: 3, max: 15, value: 6 },
      breedte: { label: 'Breedte', min: 10, max: 80, value: 20 },
    },
    // Ligt plat op zijn zijkant, zo print je een haak het sterkst.
    build(p) {
      const D = clamp(p.uitsteek, 15, 120), P = clamp(p.plaat, 20, 150), W = clamp(p.breedte, 10, 80);
      const t = Math.min(clamp(p.dikte, 3, 15), D / 3, P / 3);
      const L = Math.max(t + 2, Math.min(clamp(p.lip, 5, 60), P));
      const profile = [[0, 0], [D, 0], [D, L], [D - t, L], [D - t, t], [t, t], [t, P], [0, P]];
      const m = new Mesh();
      m.wall(profile, 0, W, true);
      m.cap(profile, W, true);
      m.cap(profile, 0, false);
      return m.done();
    },
  },
};

/** Standaardwaarden van een sjabloon. */
export const defaults = (key) => Object.fromEntries(Object.entries(TEMPLATES[key].params).map(([k, v]) => [k, v.value]));

/** Binaire STL van driehoeken, voor de upload. */
export function toStl(positions, name = 'printlocal') {
  const n = positions.length / 9;
  const buf = new ArrayBuffer(84 + n * 50);
  const view = new DataView(buf);
  const header = `Printlocal configurator: ${name}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const o = 84 + t * 50 + 12;
    for (let k = 0; k < 9; k++) view.setFloat32(o + k * 4, positions[t * 9 + k], true);
  }
  return new Uint8Array(buf);
}
