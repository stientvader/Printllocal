// Doorloopt de hele keten via HTTP: aanbieder maakt profiel, klant uploadt,
// kiest, betaalt; opdracht wordt geprint, ontvangen en beoordeeld. Controleert
// onderweg dat buitenstaanders nergens bij kunnen.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'printllocal-test-'));
process.env.DEMO = '0';

const { createApp } = await import('../src/app.js');
const { get, run } = await import('../src/db.js');
const { sampleStl } = await import('../src/sample.js');
const { analyzeMesh } = await import('../shared/mesh.js');
const { estimate, price } = await import('../shared/estimate.js');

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

/** Minimale browser: onthoudt cookies, volgt geen redirects. */
class Client {
  cookies = new Map();

  async request(method, url, { form, json, body, headers = {} } = {}) {
    const init = { method, redirect: 'manual', headers: { ...headers, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } };
    if (form) {
      init.body = new URLSearchParams(form);
    } else if (json) {
      init.body = JSON.stringify(json);
      init.headers['content-type'] = 'application/json';
    } else if (body) {
      init.body = body;
      init.headers['content-type'] = 'application/octet-stream';
    }
    const res = await fetch(base + url, init);
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const eq = pair.indexOf('=');
      const value = pair.slice(eq + 1);
      if (value) this.cookies.set(pair.slice(0, eq), value);
      else this.cookies.delete(pair.slice(0, eq));
    }
    return res;
  }
  get = (url, opts) => this.request('GET', url, opts);
  post = (url, opts) => this.request('POST', url, opts);

  async register(name, email) {
    const res = await this.post('/registreren', { form: { naam: name, email, wachtwoord: 'geheim-wachtwoord' } });
    assert.equal(res.status, 303);
    return this;
  }
}

const provider = new Client();
const customer = new Client();
const outsider = new Client();
const guest = new Client();

const OPTIONS = { materiaal: 'PLA', kwaliteit: 'standard', vulling: '25', schaal: '100', aantal: '2' };
const ctx = {};

test('aanbieder maakt een profiel met printer, materiaal en tarieven', async () => {
  await provider.register('Piet Printer', 'piet@example.com');
  assert.equal((await provider.post('/aanbieder/start', { form: { naam: 'Piets Printservice', plaats: 'Utrecht', bio: '' } })).status, 303);

  // Zonder printer en materiaal nog niet zichtbaar.
  assert.ok(!(await (await guest.get('/aanbieders')).text()).includes('Piets Printservice'));

  await provider.post('/aanbieder/printers', { form: { naam: 'Testprinter', techniek: 'FDM', x: '220', y: '220', z: '250' } });
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'PLA', prijs: '40,00', kleuren: 'zwart, wit' } });
  await provider.post('/aanbieder/tarieven', {
    form: { uurtarief: '1,50', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1', opmerking: '' },
  });
  // Pas zichtbaar als de aanbieder zichzelf aanzet.
  assert.ok(!(await (await guest.get('/aanbieders')).text()).includes('Piets Printservice'));
  await provider.post('/aanbieder/beschikbaar', { form: { beschikbaar: '1' } });

  assert.ok((await (await guest.get('/aanbieders')).text()).includes('Piets Printservice'));
  ctx.providerId = get('SELECT id FROM providers').id;
  assert.equal(get('SELECT price_per_kg_cents AS c FROM provider_materials').c, 4000);
});

test('ongeldige invoer in het profiel wordt geweigerd', async () => {
  const res = await provider.post('/aanbieder/tarieven', { form: { uurtarief: '-5', starttarief: '2,50', levertijd: '3', ophalen: '1' } });
  assert.equal(res.status, 400);
  const page = await res.text();
  assert.ok(page.includes('Het uurtarief moet tussen') && page.includes('value="-5"'), 'fout bij het formulier, invoer blijft staan');
  assert.equal(get('SELECT hourly_rate_cents AS c FROM providers').c, 150);
  await provider.post('/aanbieder/tarieven', { form: { uurtarief: '€ 2', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1' } });
  assert.equal(get('SELECT hourly_rate_cents AS c FROM providers').c, 200, 'euroteken mag');
  await provider.post('/aanbieder/tarieven', { form: { uurtarief: '1,50', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1' } });
  await provider.post('/aanbieder/printers', { form: { naam: 'Te groot', techniek: 'FDM', x: '99999', y: '220', z: '250' } });
  assert.equal(get('SELECT COUNT(*) AS n FROM printers').n, 1);
});

test('upload zonder account: model wordt gemeten en opgeslagen', async () => {
  const res = await guest.post('/api/modellen?naam=../../Tandwiel%20v2.stl', { body: sampleStl() });
  assert.equal(res.status, 201);
  ctx.token = (await res.json()).token;
  const model = get('SELECT * FROM models WHERE token = ?', ctx.token);
  assert.equal(model.filename, 'Tandwiel v2.stl'); // pad uit de naam gestript
  assert.ok(Math.abs(model.volume_mm3 - analyzeMesh(sampleStl(), 'a.stl').volume) < 1e-6);

  assert.equal((await guest.post('/api/modellen?naam=virus.exe', { body: sampleStl() })).status, 400);
  assert.equal((await guest.post('/api/modellen?naam=kapot.stl', { body: Buffer.from('geen model') })).status, 400);
});

test('offerte: prijs volgt de formule en is gelijk voor browser- en servermeting', async () => {
  const mesh = analyzeMesh(sampleStl(), 'a.stl');
  const metrics = { volume: mesh.volume, area: mesh.area, size: mesh.size };
  const est = estimate(metrics, { material: 'PLA', quality: 'standard', infill: 25, scalePct: 100 });
  ctx.expected = price(est, 2, { pricePerKgCents: 4000, hourlyRateCents: 150, startupFeeCents: 250 });
  const shown = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(ctx.expected.printCents / 100);

  const fromModel = await (await guest.post('/api/offertes', { json: { ...OPTIONS, model: ctx.token } })).json();
  const fromBrowser = await (await guest.post('/api/offertes', { json: { ...OPTIONS, metrics } })).json();
  assert.ok(fromModel.html.includes('Piets Printservice'));
  assert.ok(fromModel.html.includes(shown), `verwacht ${shown} in de offerte`);
  assert.equal(fromModel.html, fromBrowser.html);

  // Met "verzenden" staat de prijs er inclusief verzendkosten.
  const shipped = await (await guest.post('/api/offertes', { json: { ...OPTIONS, levering: 'shipping', model: ctx.token } })).json();
  const inclusive = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format((ctx.expected.printCents + 595) / 100);
  assert.ok(shipped.html.includes(inclusive) && shipped.title.includes(inclusive), `verwacht ${inclusive} inclusief verzenden`);

  // Te groot voor de printer (54 mm × 5 = 270 mm > 250 mm).
  const big = await (await guest.post('/api/offertes', { json: { ...OPTIONS, schaal: '500', model: ctx.token } })).json();
  assert.ok(!big.html.includes('data-choose'));
  // Materiaal dat niemand aanbiedt.
  const petg = await (await guest.post('/api/offertes', { json: { ...OPTIONS, materiaal: 'PETG', model: ctx.token } })).json();
  assert.ok(!petg.html.includes('data-choose'));
  assert.equal((await guest.post('/api/offertes', { json: { ...OPTIONS, aantal: '0', model: ctx.token } })).status, 400);
});

test('afrekenen vereist inloggen en komt daarna terug op dezelfde plek', async () => {
  ctx.checkoutUrl = `/bestellen?${new URLSearchParams({ ...OPTIONS, model: ctx.token, aanbieder: ctx.providerId })}`;
  const res = await guest.get(ctx.checkoutUrl);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `/inloggen?next=${encodeURIComponent(ctx.checkoutUrl)}`);

  await customer.register('Karin Klant', 'karin@example.com');
  const page = await customer.get(ctx.checkoutUrl);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes('Piets Printservice'));
});

test('bestellen: server rekent de prijs zelf uit; ongeldige keuzes worden geweigerd', async () => {
  const form = { ...OPTIONS, model: ctx.token, aanbieder: ctx.providerId, kleur: 'zwart', levering: 'shipping', adres: 'Karin Klant, Dorpsstraat 1, 1234 AB Utrecht', opmerking: '<b>Graag stevig</b>', rechten: '1' };

  assert.equal((await customer.post('/bestellen', { form: { ...form, kleur: 'goud' } })).status, 400);
  assert.equal((await customer.post('/bestellen', { form: { ...form, adres: '' } })).status, 400);
  assert.equal((await provider.post('/bestellen', { form })).status, 400, 'bij jezelf bestellen kan niet');
  assert.equal(get('SELECT COUNT(*) AS n FROM orders').n, 0);

  const res = await customer.post('/bestellen', { form: { ...form, total_cents: '1', prijs: '0,01' } });
  assert.equal(res.status, 303);
  ctx.payUrl = res.headers.get('location');
  assert.match(ctx.payUrl, /^\/betalen\/demo_[0-9a-f]{24}$/);

  const order = get('SELECT * FROM orders');
  ctx.orderId = order.id;
  assert.equal(order.status, 'awaiting_payment');
  assert.equal(order.material_cents + order.machine_cents + order.startup_cents, ctx.expected.printCents);
  assert.equal(order.total_cents, ctx.expected.printCents + 595, 'vaste prijs brievenbuspakje');
  assert.equal(order.fee_cents, Math.round(ctx.expected.printCents * 0.1));
  assert.equal(order.payout_cents, order.total_cents - order.shipping_cents - order.fee_cents, 'verzendlabel is voor Printllocal');
});

test('onbetaalde bestelling is onzichtbaar voor de aanbieder; alleen de klant kan betalen', async () => {
  assert.equal((await provider.get(`/bestellingen/${ctx.orderId}`)).status, 404);
  assert.equal((await provider.get(ctx.payUrl)).status, 404);
  assert.equal((await outsider.register('Otto Onbekend', 'otto@example.com')).cookies.size > 0, true);
  assert.equal((await outsider.post(ctx.payUrl, { form: { methode: 'ideal' } })).status, 404);
  assert.equal(get('SELECT status FROM orders').status, 'awaiting_payment');

  assert.equal((await customer.get(ctx.payUrl)).status, 200);
  assert.equal((await customer.post(ctx.payUrl, { form: { methode: 'ideal' } })).status, 303);
  assert.equal(get('SELECT status FROM orders').status, 'paid');
  assert.equal(get('SELECT status FROM payments').status, 'paid');

  // Nog een keer betalen verandert niets.
  await customer.post(ctx.payUrl, { form: { methode: 'ideal' } });
  assert.equal(get('SELECT COUNT(*) AS n FROM payments').n, 1);
});

test('buitenstaander kan niets met de bestelling, het bestand of het gesprek', async () => {
  const id = ctx.orderId;
  assert.equal((await outsider.get(`/bestellingen/${id}`)).status, 404);
  assert.equal((await outsider.get(`/bestellingen/${id}/bestand`)).status, 404);
  await outsider.post(`/bestellingen/${id}/actie`, { form: { actie: 'accept' } });
  await outsider.post(`/bestellingen/${id}/actie`, { form: { actie: 'cancel' } });
  assert.equal(get('SELECT status FROM orders').status, 'paid');
  assert.equal((await outsider.get('/berichten/1')).status, 404);
  assert.equal((await outsider.get('/api/berichten/1')).status, 404);
  assert.equal((await outsider.post('/api/berichten/1', { json: { bericht: 'hoi' } })).status, 404);
  assert.equal((await guest.get(`/bestellingen/${id}`)).status, 302);
});

test('aanbieder: bestand downloaden, accepteren en verzenden; rollen worden afgedwongen', async () => {
  const id = ctx.orderId;
  const page = await (await provider.get(`/bestellingen/${id}`)).text();
  assert.ok(page.includes('Dorpsstraat 1'));
  assert.ok(page.includes('&lt;b&gt;Graag stevig&lt;/b&gt;') && !page.includes('<b>Graag stevig</b>'), 'opmerking moet ge-escapet zijn');

  const file = await provider.get(`/bestellingen/${id}/bestand`);
  assert.equal(file.status, 200);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), sampleStl());

  const act = (client, actie) => client.post(`/bestellingen/${id}/actie`, { form: { actie } });
  await act(customer, 'accept'); // klant mag niet namens de aanbieder accepteren
  assert.equal(get('SELECT status FROM orders').status, 'paid');
  await act(provider, 'complete'); // aanbieder mag de ontvangst niet zelf bevestigen
  await act(provider, 'ship'); // en geen stappen overslaan
  assert.equal(get('SELECT status FROM orders').status, 'paid');

  await act(provider, 'accept');
  assert.equal(get('SELECT status FROM orders').status, 'printing');
  await act(customer, 'cancel'); // annuleren kan niet meer als er geprint wordt
  assert.equal(get('SELECT status FROM orders').status, 'printing');
  await provider.post(`/bestellingen/${id}/actie`, { form: { actie: 'ship', tracking: '' } });
  assert.equal(get('SELECT status FROM orders').status, 'printing', 'verzenden zonder track & trace kan niet');
  await provider.post(`/bestellingen/${id}/actie`, { form: { actie: 'ship', tracking: '3S ABCD 1234567' } });
  assert.equal(get('SELECT status FROM orders').status, 'shipped');
  assert.equal(get('SELECT tracking_code FROM orders').tracking_code, '3SABCD1234567');
  assert.ok((await (await customer.get(`/bestellingen/${id}`)).text()).includes('3SABCD1234567'));
});

test('beoordelen kan pas na ontvangst, en maar één keer', async () => {
  const id = ctx.orderId;
  const review = (client, sterren) => client.post(`/bestellingen/${id}/beoordeling`, { form: { sterren, toelichting: 'Netjes geprint' } });

  assert.equal((await review(customer, '5')).status, 400);
  await customer.post(`/bestellingen/${id}/actie`, { form: { actie: 'complete' } });
  assert.equal(get('SELECT status FROM orders').status, 'completed');

  assert.equal((await review(provider, '5')).status, 400, 'aanbieder kan zichzelf niet beoordelen');
  assert.equal((await review(customer, '9')).status, 400);
  assert.equal((await review(customer, '4')).status, 303);
  assert.equal((await review(customer, '1')).status, 400);
  assert.equal(get('SELECT COUNT(*) AS n FROM reviews').n, 1);

  const profile = await (await guest.get(`/aanbieders/${ctx.providerId}`)).text();
  assert.ok(profile.includes('Netjes geprint'));
  assert.ok(profile.includes('1 opdracht afgerond'));
});

test('berichten: beide kanten lezen en schrijven, inhoud wordt ge-escapet', async () => {
  const list = await (await provider.get('/berichten')).text();
  assert.ok(list.includes('Karin Klant'));

  assert.equal((await customer.post('/api/berichten/1', { json: { bericht: 'Dank je! <script>alert(1)</script>' } })).status, 200);
  assert.equal((await customer.post('/api/berichten/1', { json: { bericht: '   ' } })).status, 400);

  const { messages } = await (await provider.get('/api/berichten/1?na=0')).json();
  const last = messages.at(-1).html;
  assert.ok(last.includes('&lt;script&gt;') && !last.includes('<script>'));
  assert.ok(last.includes('msg-theirs'));

  // Na het lezen geen ongelezen berichten meer voor de aanbieder, wel een nieuw gesprek kunnen starten als klant.
  assert.equal((await (await provider.get('/api/berichten/1?na=' + messages.at(-1).id)).json()).messages.length, 0);
  const start = await outsider.post('/berichten/start', { form: { aanbieder: ctx.providerId } });
  assert.equal(start.status, 303);
  assert.equal(start.headers.get('location'), '/berichten/2');
  assert.equal((await provider.post('/berichten/start', { form: { aanbieder: ctx.providerId } })).status, 404, 'geen gesprek met jezelf');
});

test('annuleren vóór acceptatie stort de betaling terug', async () => {
  const form = { ...OPTIONS, aantal: '1', model: ctx.token, aanbieder: ctx.providerId, kleur: 'wit', levering: 'pickup', rechten: '1' };
  const payUrl = (await outsider.post('/bestellen', { form })).headers.get('location');
  await outsider.post(payUrl, { form: { methode: 'creditcard' } });
  const id = get('SELECT MAX(id) AS id FROM orders').id;
  await outsider.post(`/bestellingen/${id}/actie`, { form: { actie: 'cancel' } });
  assert.equal(get('SELECT status FROM orders WHERE id = ?', id).status, 'cancelled');
  assert.equal(get('SELECT status FROM payments WHERE order_id = ?', id).status, 'refunded');
  assert.equal((await provider.get(`/bestellingen/${id}/bestand`)).status, 404);
});

test('gepauzeerde aanbieder krijgt geen nieuwe bestellingen', async () => {
  await provider.post('/aanbieder/beschikbaar', { form: { beschikbaar: '0' } });
  const offers = await (await guest.post('/api/offertes', { json: { ...OPTIONS, model: ctx.token } })).json();
  assert.ok(!offers.html.includes('data-choose'));

  const before = get('SELECT COUNT(*) AS n FROM orders').n;
  const res = await customer.post('/bestellen', { form: { ...OPTIONS, model: ctx.token, aanbieder: ctx.providerId, kleur: 'zwart', levering: 'pickup', rechten: '1' } });
  assert.equal(res.headers.get('location'), '/nieuw');
  assert.equal(get('SELECT COUNT(*) AS n FROM orders').n, before);
  run('UPDATE providers SET available = 1');
});

test('verzoeken vanaf een andere site worden geweigerd (CSRF)', async () => {
  const res = await customer.post('/account', { form: { naam: 'Gehackt', plaats: '' }, headers: { origin: 'https://kwaadaardig.example' } });
  assert.equal(res.status, 403);
  assert.equal(get(`SELECT name FROM users WHERE email = 'karin@example.com'`).name, 'Karin Klant');
});

test('inloggen: fout wachtwoord geweigerd, juiste wachtwoord werkt, uitloggen beëindigt de sessie', async () => {
  const fresh = new Client();
  assert.equal((await fresh.post('/inloggen', { form: { email: 'karin@example.com', wachtwoord: 'fout' } })).status, 401);
  const ok = await fresh.post('/inloggen', { form: { email: 'KARIN@example.com', wachtwoord: 'geheim-wachtwoord', next: 'https://kwaadaardig.example' } });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), '/', 'geen redirect naar buiten');
  assert.equal((await fresh.get('/bestellingen')).status, 200);

  const sid = fresh.cookies.get('sid');
  await fresh.post('/uitloggen');
  fresh.cookies.set('sid', sid); // een gestolen cookie werkt na uitloggen niet meer
  assert.equal((await fresh.get('/bestellingen')).status, 302);
  assert.ok(!get('SELECT password_hash AS h FROM users LIMIT 1').h.includes('geheim'));
});
