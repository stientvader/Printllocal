import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMesh, MeshError } from '../shared/mesh.js';
import { estimate, price, fits } from '../shared/estimate.js';
import { sampleStl, sampleVolume } from '../src/sample.js';

// Kubus van 20 mm, op afstand van de oorsprong om de numerieke stabiliteit te testen.
const CUBE_VERTS = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]]
  .map(([x, y, z]) => [x + 500, y - 300, z + 40]);
const CUBE_QUADS = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

const asciiStl = () => {
  const tris = CUBE_QUADS.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
  const facet = (t) => `facet normal 0 0 0\n outer loop\n${t.map((i) => `  vertex ${CUBE_VERTS[i].join(' ')}`).join('\n')}\n endloop\nendfacet`;
  return Buffer.from(`solid kubus\n${tris.map(facet).join('\n')}\nendsolid kubus\n`);
};

const obj = () =>
  Buffer.from(
    `# kubus\n${CUBE_VERTS.map((v) => `v ${v.join(' ')}`).join('\n')}\n${CUBE_QUADS.map((q) => `f ${q.map((i) => `${i + 1}/1/1`).join(' ')}`).join('\n')}\n`,
  );

const near = (actual, expected, tolerance = 1e-3) =>
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * tolerance, `${actual} wijkt af van ${expected}`);

test('binaire STL: volume van het voorbeeld-tandwiel klopt met de exacte waarde', () => {
  const mesh = analyzeMesh(sampleStl(), 'tandwiel.stl');
  assert.equal(mesh.format, 'stl');
  assert.equal(mesh.triangles, (sampleStl().length - 84) / 50);
  near(mesh.volume, sampleVolume());
  near(mesh.size[2], 8);
  near(mesh.size[0], 54, 0.02);
});

test('ASCII-STL: kubus van 20 mm', () => {
  const mesh = analyzeMesh(asciiStl(), 'Kubus.STL');
  assert.equal(mesh.triangles, 12);
  near(mesh.volume, 8000);
  near(mesh.area, 2400);
  mesh.size.forEach((d) => near(d, 20));
});

test('OBJ: vierhoeken en v/vt/vn-indices', () => {
  const mesh = analyzeMesh(obj(), 'kubus.obj');
  assert.equal(mesh.format, 'obj');
  assert.equal(mesh.triangles, 12);
  near(mesh.volume, 8000);
});

test('binaire STL die met "solid" begint wordt toch binair gelezen', () => {
  const file = Buffer.from(sampleStl());
  file.write('solid ', 0, 'ascii');
  near(analyzeMesh(file, 'x.stl').volume, sampleVolume());
});

test('ongeldige bestanden geven een nette foutmelding', () => {
  const garbage = Buffer.alloc(5000);
  for (let i = 0; i < garbage.length; i++) garbage[i] = (i * 7919) % 251;
  assert.throws(() => analyzeMesh(garbage, 'foto.stl'), MeshError);
  assert.throws(() => analyzeMesh(Buffer.from('hallo'), 'leeg.stl'), MeshError);
  assert.throws(() => analyzeMesh(Buffer.from('v 0 0 0\nf 1 2 3\nf 1 2 3\nf 1 2 3\nf 1 2 3\n'), 'kapot.obj'), MeshError);
  assert.throws(() => analyzeMesh(sampleStl(), 'model.step'), MeshError);
});

const cube = { volume: 8000, area: 2400, size: [20, 20, 20] };
const base = { material: 'PLA', quality: 'standard', infill: 25, scalePct: 100 };

test('schatting: realistische orde van grootte en logische richting', () => {
  const e = estimate(cube, base);
  assert.ok(e.weightG > 3 && e.weightG < 7, `gewicht ${e.weightG} g`);
  assert.ok(e.minutes > 15 && e.minutes < 60, `tijd ${e.minutes} min`);

  assert.ok(estimate(cube, { ...base, infill: 100 }).weightG > e.weightG);
  near(estimate(cube, { ...base, infill: 100 }).weightG, 8 * 1.24 * 1.05, 0.02); // massief = volume × dichtheid
  assert.ok(estimate(cube, { ...base, quality: 'fine' }).minutes > e.minutes);
  assert.ok(estimate(cube, { ...base, quality: 'draft' }).minutes < e.minutes);
  assert.ok(estimate(cube, { ...base, material: 'ABS' }).weightG < e.weightG);

  const double = estimate(cube, { ...base, scalePct: 200 });
  assert.deepEqual(double.size, [40, 40, 40]);
  assert.ok(double.weightG > e.weightG * 4 && double.weightG < e.weightG * 8);
});

test('prijs: materiaal + machinetijd + starttarief, in hele centen', () => {
  const p = price({ weightG: 100, minutes: 90 }, 2, { pricePerKgCents: 4000, hourlyRateCents: 150, startupFeeCents: 250 });
  assert.deepEqual(p, { materialCents: 800, machineCents: 450, startupCents: 250, printCents: 1500 });
});

test('past het model in de printer, in elke oriëntatie', () => {
  assert.ok(fits([200, 50, 240], [220, 220, 250]));
  assert.ok(fits([240, 50, 200], [220, 220, 250])); // gekanteld past het wel
  assert.ok(!fits([230, 230, 10], [220, 220, 250]));
});

// ---------------------------------------------------------------- configurator

const { TEMPLATES, defaults, toStl } = await import('../shared/parts.js');

/** Elke rand moet precies twee keer voorkomen, in tegengestelde richting: dan is het model dicht. */
function openEdges(pos) {
  const key = (i) => [pos[i], pos[i + 1], pos[i + 2]].map((v) => v.toFixed(4)).join(',');
  const count = new Map();
  for (let t = 0; t < pos.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const e = `${key(t + k * 3)}|${key(t + ((k + 1) % 3) * 3)}`;
      count.set(e, (count.get(e) || 0) + 1);
    }
  }
  let open = 0;
  for (const [e, n] of count) {
    const [a, b] = e.split('|');
    if (n !== 1 || count.get(`${b}|${a}`) !== 1) open++;
  }
  return open;
}

test('configurator: elk sjabloon geeft een dicht model met het juiste volume', () => {
  const expected = {
    ring: Math.PI * (10 ** 2 - 4 ** 2) * 10,
    haak: (40 * 6 + 54 * 6 + 9 * 6) * 20,
    knop: Math.PI * 15 ** 2 * 15 - Math.PI * 3 ** 2 * 10, // zonder platte kant: ongeveer
  };
  for (const key of Object.keys(TEMPLATES)) {
    const positions = TEMPLATES[key].build(defaults(key));
    assert.equal(openEdges(positions), 0, `${key} is niet dicht`);
    const mesh = analyzeMesh(toStl(positions, key), `${key}.stl`);
    assert.ok(mesh.volume > 0);
    if (expected[key]) near(mesh.volume, expected[key], key === 'knop' ? 0.02 : 0.005);
  }
});

test('configurator: maten buiten de grenzen worden ingeperkt, het model blijft dicht', () => {
  const knob = TEMPLATES.knop.build({ diameter: 1, hoogte: 999, gat: 50, diepte: 999, plat: 99 });
  assert.equal(openEdges(knob), 0);
  const mesh = analyzeMesh(toStl(knob), 'knop.stl');
  near(mesh.size[0], 15, 0.01);
  near(mesh.size[2], 40, 0.01);
  const box = TEMPLATES.doosje.build({ breedte: 20, diepte: 20, hoogte: 10, wand: 5, hoek: 20 });
  assert.equal(openEdges(box), 0);
});
