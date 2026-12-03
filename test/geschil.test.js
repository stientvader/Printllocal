// Geschil met Printllocal als scheidsrechter, het zelflerende prijsmodel en de verzendregels.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'printllocal-geschil-'));
process.env.DEMO = '0';
process.env.ADMIN_EMAILS = 'baas@example.com';

const { createApp } = await import('../src/app.js');
const { db, get, run } = await import('../src/db.js');
const { sampleStl } = await import('../src/sample.js');
const { factorsFor, resetCalibrationCache } = await import('../src/services/calibration.js');
const { packageFor, packageFits, estimate } = await import('../shared/estimate.js');
const { analyzeMesh } = await import('../shared/mesh.js');

let server;
let base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});

class Client {
  cookies = new Map();
  async request(method, url, { form, body } = {}) {
    const init = { method, redirect: 'manual', headers: { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } };
    if (form) init.body = new URLSearchParams(form);
    else if (body) { init.body = body; init.headers['content-type'] = 'application/octet-stream'; }
    const res = await fetch(base + url, init);
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const eq = pair.indexOf('=');
      if (pair.slice(eq + 1)) this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
      else this.cookies.delete(pair.slice(0, eq));
    }
    return res;
  }
  get = (url) => this.request('GET', url);
  post = (url, opts) => this.request('POST', url, opts);
  async register(name, email) {
    assert.equal((await this.post('/registreren', { form: { naam: name, email, wachtwoord: 'geheim-wachtwoord' } })).status, 303);
    return this;
  }
}

const customer = new Client();
const provider = new Client();
const admin = new Client();
const outsider = new Client();
const ctx = {};

test('voorbereiding: betaalde, opgeleverde bestelling met een probleem', async () => {
  await provider.register('Piet Printer', 'piet@example.com');
  await provider.post('/aanbieder/start', { form: { naam: 'Piets Printservice', plaats: 'Utrecht', bio: '' } });
  await provider.post('/aanbieder/printers', { form: { naam: 'Testprinter', techniek: 'FDM', x: '220', y: '220', z: '250' } });
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'PLA', prijs: '40', kleuren: 'zwart' } });
  await provider.post('/aanbieder/tarieven', { form: { uurtarief: '1,50', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1' } });
  await provider.post('/aanbieder/beschikbaar', { form: { beschikbaar: '1' } });
  await customer.register('Karin Klant', 'karin@example.com');
  await admin.register('De Baas', 'baas@example.com');
  await outsider.register('Otto Onbekend', 'otto@example.com');

  const token = (await (await customer.post('/api/modellen?naam=tandwiel.stl', { body: sampleStl() })).json()).token;
  const form = { model: token, aanbieder: get('SELECT id FROM providers').id, materiaal: 'PLA', kwaliteit: 'standard', vulling: '25', schaal: '100', aantal: '1', kleur: 'zwart', levering: 'pickup', rechten: '1' };
  assert.equal((await customer.post('/bestellen', { form: { ...form, rechten: '' } })).status, 400, 'zonder rechtenverklaring geen bestelling');
  const payUrl = (await customer.post('/bestellen', { form })).headers.get('location');
  await customer.post(payUrl, { form: { methode: 'ideal' } });
  ctx.id = get('SELECT id FROM orders').id;
  assert.equal(get('SELECT rights_confirmed FROM orders').rights_confirmed, 1);

  const act = (client, form) => client.post(`/bestellingen/${ctx.id}/actie`, { form });
  await act(provider, { actie: 'accept', slicer_gram: '9', slicer_uur: '1', slicer_min: '5' });
  await act(provider, { actie: 'ship' });
  await act(provider, { actie: 'handover' });
  assert.ok(get('SELECT handed_over_at FROM orders').handed_over_at);
  await act(customer, { actie: 'problem', reden: 'De tanden zijn afgebroken bij het uitpakken.' });
  assert.equal(get('SELECT status FROM orders').status, 'printing');
});

test('geschil openen: alleen de betrokkenen, met een echt verhaal', async () => {
  const open = (client, verhaal) => client.post(`/bestellingen/${ctx.id}/geschil`, { form: { verhaal } });
  await open(outsider, 'Ik wil ook meebeslissen over deze bestelling.');
  await open(customer, 'kort');
  assert.equal(get('SELECT COUNT(*) AS n FROM disputes').n, 0);

  const res = await open(customer, 'Twee tanden zijn afgebroken. Ik wil mijn geld terug, niet opnieuw.');
  ctx.url = res.headers.get('location');
  assert.match(ctx.url, /^\/geschillen\/\d+$/);
  assert.equal((await open(provider, 'Ik open er nog een overheen, dat mag niet.')).status, 303);
  assert.equal(get('SELECT COUNT(*) AS n FROM disputes').n, 1, 'één open geschil per bestelling');

  // Zolang het geschil loopt, staat alles stil.
  await provider.post(`/bestellingen/${ctx.id}/actie`, { form: { actie: 'ship' } });
  assert.equal(get('SELECT status FROM orders').status, 'printing');
  assert.equal((await outsider.get(ctx.url)).status, 404);
});

test('verhalen blijven verborgen tot beide er zijn; daarna een gesprek met z\'n drieën', async () => {
  let page = await (await provider.get(ctx.url)).text();
  assert.ok(!page.includes('Ik wil mijn geld terug'), 'aanbieder ziet het verhaal van de klant nog niet');
  assert.ok(page.includes('Jouw kant van het verhaal'));
  assert.ok((await (await admin.get(ctx.url)).text()).includes('Ik wil mijn geld terug'), 'beheerder ziet alles');
  assert.equal((await customer.post(`${ctx.url}/bericht`, { form: { bericht: 'Al iets te melden?' } })).status, 400, 'gesprek nog dicht');

  assert.equal((await provider.post(`${ctx.url}/verhaal`, { form: { verhaal: 'Ze waren heel toen ik ze afgaf; ik print graag opnieuw.' } })).status, 303);
  page = await (await provider.get(ctx.url)).text();
  assert.ok(page.includes('Ik wil mijn geld terug') && page.includes('ik print graag opnieuw'));
  assert.equal((await provider.post(`${ctx.url}/verhaal`, { form: { verhaal: 'Nog een keer mijn verhaal, met meer woorden.' } })).status, 400);

  await admin.post(`${ctx.url}/bericht`, { form: { bericht: 'Kun je een foto van de tanden sturen?' } });
  await customer.post(`${ctx.url}/bericht`, { form: { bericht: '<b>Ja</b>, komt eraan.' } });
  const log = await (await provider.get(ctx.url)).text();
  assert.ok(log.includes('Kun je een foto') && log.includes('&lt;b&gt;Ja&lt;/b&gt;'));
});

test('alleen een beheerder beslist; deels terug verlaagt de uitbetaling', async () => {
  assert.equal((await customer.post(`${ctx.url}/beslissing`, { form: { beslissing: 'refund', toelichting: 'Ik beslis zelf wel.' } })).status, 404);
  assert.equal((await provider.get('/beheer')).status, 404);
  assert.ok((await (await admin.get('/beheer')).text()).includes(`Bestelling #${ctx.id}`));

  const before = get('SELECT * FROM orders').payout_cents;
  assert.equal((await admin.post(`${ctx.url}/beslissing`, { form: { beslissing: 'partial', bedrag: '9999', toelichting: 'Te veel.' } })).status, 400);
  assert.equal((await admin.post(`${ctx.url}/beslissing`, { form: { beslissing: 'partial', bedrag: '2,00', toelichting: 'Beschadigd bij het uitpakken; de helft van de schuld bij elk.' } })).status, 303);

  const order = get('SELECT * FROM orders');
  assert.equal(order.status, 'completed');
  // De commissie geldt alleen nog over wat de printer overhoudt.
  const print = order.total_cents - order.shipping_cents;
  assert.equal(order.fee_cents, Math.round((print - 200) * 0.1));
  assert.equal(order.payout_cents, print - 200 - order.fee_cents);
  assert.ok(order.payout_cents > before - 200);
  assert.equal(order.refunded_cents, 200);
  assert.equal(get(`SELECT amount_cents FROM payments WHERE method = 'terugbetaling'`).amount_cents, 200);
  assert.equal(get('SELECT decision FROM disputes').decision, 'partial');
  assert.ok((await (await customer.get(ctx.url)).text()).includes('Deel van het geld terug'));
  assert.equal((await admin.post(`${ctx.url}/beslissing`, { form: { beslissing: 'reject', toelichting: 'Toch maar anders.' } })).status, 400, 'beslissing is definitief');
});

test('prijsmodel leert van slicerwaarden, maar laat zich niet gek maken', () => {
  resetCalibrationCache();
  run('DELETE FROM calibration_samples');
  db.exec('PRAGMA foreign_keys = OFF'); // losse metingen zonder echte bestellingen
  assert.deepEqual(factorsFor('PLA', false), { weight: 1, time: 1 }, 'zonder metingen geen correctie');

  const order = get('SELECT * FROM orders');
  const add = (i, w, t) => run(
    'INSERT INTO calibration_samples (order_id, provider_id, material, has_support, est_weight_g, act_weight_g, est_minutes, act_minutes) VALUES (?, ?, ?, 0, 10, ?, 60, ?)',
    order.id + 1000 + i, order.provider_id, 'PLA', w, t,
  );
  add(0, 12, 72);
  resetCalibrationCache();
  const one = factorsFor('PLA', false);
  assert.ok(one.weight > 1 && one.weight < 1.08, `één meting schuift maar een beetje (${one.weight})`);

  for (let i = 1; i < 40; i++) add(i, 12, 72);
  add(99, 500, 6000); // tikfout: wordt genegeerd
  resetCalibrationCache();
  const many = factorsFor('PLA', false);
  assert.ok(many.weight > 1.15 && many.weight < 1.21, `veel metingen: dicht bij 1,2 (${many.weight})`);
  assert.ok(many.time > 1.15 && many.time < 1.21);
  assert.ok(factorsFor('PETG', false).weight > 1, 'andere materialen leren mee via het totaal');
  assert.ok(factorsFor('PETG', false).weight < many.weight, '...maar minder sterk');
  db.exec('PRAGMA foreign_keys = ON');
});

test('steunmateriaal: een overhang telt mee, een plat model niet', () => {
  const flat = analyzeMesh(sampleStl(), 'tandwiel.stl');
  assert.ok(flat.support < 1, `plat tandwiel heeft geen steun nodig (${flat.support})`);

  // Een T-vorm: dunne paal met een brede plaat erop. Onder de plaat is steun nodig.
  const box = (x0, y0, z0, x1, y1, z1) => {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    return q.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap((i) => v[i]));
  };
  const tee = new Float32Array([...box(18, 18, 0, 22, 22, 20), ...box(0, 0, 20, 40, 40, 24)]);
  const stl = Buffer.alloc(84 + (tee.length / 9) * 50);
  stl.writeUInt32LE(tee.length / 9, 80);
  for (let t = 0; t < tee.length / 9; t++) for (let k = 0; k < 9; k++) stl.writeFloatLE(tee[t * 9 + k], 84 + t * 50 + 12 + k * 4);
  const mesh = analyzeMesh(stl, 'tee.stl');
  // Plaat 40×40 op 20 mm hoogte; de paal zelf (4×4) staat eronder. Ruimte onder de overhang ≈ 40·40·20.
  assert.ok(mesh.support > 30000 && mesh.support < 33000, `ruimte onder de overhang (${mesh.support})`);
  const options = { material: 'PLA', quality: 'standard', infill: 25, scalePct: 100 };
  assert.ok(estimate(mesh, options).weightG > estimate({ ...mesh, support: 0 }, options).weightG, 'steun maakt het zwaarder');
});

test('pakketmaat zoals bij Vinted: de kleinste die past, kleiner kiezen kan niet', () => {
  assert.equal(packageFor([54, 54, 8], 10), 'klein');
  assert.equal(packageFor([54, 54, 8], 10, 2), 'klein', 'twee gestapeld: 16 mm');
  assert.equal(packageFor([54, 54, 8], 10, 3), 'middel', 'drie gestapeld: te hoog voor de brievenbus');
  assert.equal(packageFor([200, 150, 30], 100), 'middel');
  assert.equal(packageFor([300, 200, 19], 980), 'middel', 'te zwaar voor de brievenbus');
  assert.equal(packageFor([400, 300, 300], 500), 'groot');
  assert.equal(packageFor([980, 100, 100], 500), null, 'te lang: alleen ophalen');
  assert.equal(packageFor(null, 0), 'klein', 'zonder maten (idee): klein');
  assert.ok(packageFits('groot', 'middel') && !packageFits('klein', 'middel'));
});

test('afrekenen: pakketmaat kiezen, niet kleiner dan nodig; de aanbieder krijgt geen verzendgeld', async () => {
  const token = (await (await customer.post('/api/modellen?naam=klein.stl', { body: sampleStl() })).json()).token;
  const form = { model: token, aanbieder: get('SELECT id FROM providers').id, materiaal: 'PLA', kwaliteit: 'standard', vulling: '25', schaal: '100', aantal: '1', kleur: 'zwart', levering: 'shipping', adres: 'Karin Klant, Dorpsstraat 1, 1234 AB Utrecht', rechten: '1' };
  const page = await (await customer.get(`/bestellen?${new URLSearchParams(form)}`)).text();
  assert.ok(page.includes('name="pakket" value="klein"') && page.includes(`Klein · ${new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(5.95)}`));

  await customer.post('/bestellen', { form: { ...form, pakket: 'groot' } });
  const order = get('SELECT * FROM orders ORDER BY id DESC LIMIT 1');
  assert.equal(order.package, 'groot');
  assert.equal(order.shipping_cents, 1495);
  assert.equal(order.payout_cents, order.total_cents - order.shipping_cents - order.fee_cents);

  const big = (await (await customer.post('/api/modellen?naam=groot.stl', { body: sampleStl() })).json()).token;
  assert.equal((await customer.post('/bestellen', { form: { ...form, model: big, schaal: '300', pakket: 'klein' } })).status, 400, 'past niet in klein');
});
