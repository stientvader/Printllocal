// Aanvraag -> offertes -> kiezen -> betalen -> opleveren -> probleem -> ontvangen,
// met foto's, en wie wat mag zien.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'printllocal-aanvraag-'));
process.env.DEMO = '0';

const { createApp } = await import('../src/app.js');
const { get, all, run } = await import('../src/db.js');
const { autoComplete, RELEASE } = await import('../src/services/orders.js');
const { sampleStl } = await import('../src/sample.js');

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
    if (form) {
      init.body = new URLSearchParams();
      for (const [k, v] of Object.entries(form)) for (const item of [v].flat()) init.body.append(k, item);
    } else if (body) {
      init.body = body;
      init.headers['content-type'] = 'application/octet-stream';
    }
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
  async becomeProvider(name, city) {
    await this.post('/aanbieder/start', { form: { naam: name, plaats: city, bio: '' } });
    await this.post('/aanbieder/printers', { form: { naam: 'Testprinter', techniek: 'FDM', x: '220', y: '220', z: '250' } });
    await this.post('/aanbieder/materialen', { form: { materiaal: 'PLA', prijs: '40', kleuren: 'zwart' } });
    await this.post('/aanbieder/tarieven', { form: { uurtarief: '1,50', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1' } });
    await this.post('/aanbieder/beschikbaar', { form: { beschikbaar: '1' } });
    return get('SELECT id FROM providers ORDER BY id DESC LIMIT 1').id;
  }
  async photo(bytes = PNG) {
    const res = await this.post('/api/bijlagen', { body: bytes });
    return res.status === 201 ? (await res.json()).token : res.status;
  }
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
const customer = new Client();
const anna = new Client(); // aanbieder
const bob = new Client(); // aanbieder
const outsider = new Client(); // gewone gebruiker
const ctx = {};

test('voorbereiding: twee aanbieders, een klant en een buitenstaander', async () => {
  await anna.register('Anna Aanbieder', 'anna@example.com');
  ctx.annaId = await anna.becomeProvider('Anna Print', 'Utrecht');
  await bob.register('Bob Bouwer', 'bob@example.com');
  ctx.bobId = await bob.becomeProvider('Bob 3D', 'Amersfoort');
  await customer.register('Karin Klant', 'karin@example.com');
  await outsider.register('Otto Onbekend', 'otto@example.com');
});

test('foto uploaden: alleen ingelogd en alleen echte afbeeldingen', async () => {
  assert.equal((await new Client().post('/api/bijlagen', { body: PNG })).status, 401);
  assert.equal(await customer.photo(Buffer.from('<script>alert(1)</script>')), 400);
  assert.equal(await customer.photo(Buffer.from('%PDF-1.7 geen foto')), 400);
  ctx.photo = await customer.photo();
  assert.match(ctx.photo, /^[0-9a-f]{32}$/);
  const res = await customer.get(`/bijlagen/${ctx.photo}`);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal((await outsider.get(`/bijlagen/${ctx.photo}`)).status, 404, 'losse foto is alleen van de uploader');
});

test('aanvraag plaatsen: één veld is genoeg, de rest is optioneel', async () => {
  const minimal = { omschrijving: 'Het knopje van mijn vaatwasser is afgebroken.', plaats: 'Utrecht', levering: 'pickup' };
  assert.equal((await customer.post('/aanvraag', { form: { ...minimal, omschrijving: 'kort' } })).status, 400);
  assert.equal((await customer.post('/aanvraag', { form: { ...minimal, plaats: '' } })).status, 400);
  assert.equal((await customer.post('/aanvraag', { form: { ...minimal, levering: 'shipping', adres: '' } })).status, 400);
  assert.equal((await customer.post('/aanvraag', { form: { ...minimal, deadline: '2001-01-01' } })).status, 400);
  assert.equal(get('SELECT COUNT(*) AS n FROM requests').n, 0);

  assert.equal((await customer.post('/aanvraag', { form: minimal })).status, 303);
  const simple = get('SELECT * FROM requests');
  assert.equal(simple.title, 'Het knopje van mijn vaatwasser is afgebroken.');
  assert.equal(simple.brief, '{}');

  const model = (await (await customer.post('/api/modellen?naam=knop.stl', { body: sampleStl() })).json()).token;
  const res = await customer.post('/aanvraag', {
    form: { ...minimal, omschrijving: 'Beugel voor mijn fietslamp.\n<b>Moet stevig</b> zijn.', model, rechten: '1', foto: [ctx.photo, 'x'.repeat(32)], doel: 'stevig', past: 'stuur van 31,8 mm', belasting: 'zwaar', aantal: '2', budget: '30', deadline: '2099-06-01' },
  });
  ctx.requestUrl = res.headers.get('location');
  ctx.requestId = Number(ctx.requestUrl.split('/').pop());
  const full = get('SELECT * FROM requests WHERE id = ?', ctx.requestId);
  assert.equal(full.title, 'Beugel voor mijn fietslamp.');
  assert.deepEqual(JSON.parse(full.brief), { fit: 'stuur van 31,8 mm', load: 'zwaar', deadline: '2099-06-01' });
  assert.equal(full.budget_cents, 3000);
  assert.equal(full.quantity, 2);
  assert.ok(full.model_id);
  assert.equal(get('SELECT request_id FROM attachments WHERE token = ?', ctx.photo).request_id, ctx.requestId);
});

test('aanbieders zien de aanvraag, gewone gebruikers niet', async () => {
  const list = await (await anna.get('/aanvragen')).text();
  assert.ok(list.includes('Beugel voor mijn fietslamp.'));
  const page = await (await anna.get(ctx.requestUrl)).text();
  assert.ok(page.includes('stuur van 31,8 mm') && page.includes('Zwaar') && page.includes('knop.stl'));
  assert.ok(page.includes('&lt;b&gt;Moet stevig&lt;/b&gt;') && !page.includes('<b>Moet stevig</b>'));
  assert.ok(!page.includes('Karin'), 'naam van de klant blijft verborgen tot er besteld is');
  assert.equal((await anna.get(`/bijlagen/${ctx.photo}`)).status, 200);
  assert.equal((await anna.get(`${ctx.requestUrl}/bestand`)).status, 200);

  assert.equal((await outsider.get(ctx.requestUrl)).status, 404);
  assert.equal((await outsider.get(`${ctx.requestUrl}/bestand`)).status, 404);
  assert.equal((await outsider.get(`/bijlagen/${ctx.photo}`)).status, 404);
  assert.equal((await outsider.get('/aanvragen')).status, 302, 'geen aanbieder: terug naar bestellingen');
});

test('offertes: geldig, aanpasbaar, en alleen van aanbieders', async () => {
  const offer = (client, extra = {}) => client.post(`${ctx.requestUrl}/offerte`, { form: { prijs: '24,50', levertijd: '4', materiaal: 'PETG', kleur: 'zwart', bericht: 'Ik print hem massief in PETG.', ...extra } });
  assert.equal((await offer(anna, { prijs: '2' })).status, 400, 'onder het minimum');
  assert.equal((await offer(anna, { bericht: 'ok' })).status, 400);
  assert.equal((await offer(anna, { materiaal: 'GOUD' })).status, 400);
  assert.equal((await offer(outsider)).status, 404);
  assert.equal((await offer(customer)).status, 400, 'klant kan niet op zijn eigen aanvraag bieden');

  assert.equal((await offer(anna)).status, 303);
  assert.equal((await offer(anna, { prijs: '22' })).status, 303, 'bijwerken vervangt de eerdere offerte');
  assert.equal((await offer(bob, { prijs: '19', levertijd: '7' })).status, 303);
  assert.deepEqual(all('SELECT provider_id, price_cents FROM offers ORDER BY provider_id').map((o) => `${o.provider_id}:${o.price_cents}`), [`${ctx.annaId}:2200`, `${ctx.bobId}:1900`]);

  const page = await (await customer.get(ctx.requestUrl)).text();
  assert.ok(page.includes('2 offertes') && page.includes('Anna Print') && page.includes('Bob 3D'));
  assert.ok(!(await (await bob.get(ctx.requestUrl)).text()).includes('Anna Print'), 'aanbieders zien elkaars offerte niet');
  assert.ok((await (await customer.get('/berichten')).text()).includes('Anna Print'), 'offerte komt als bericht binnen');
});

test('offerte kiezen en betalen maakt er een lopende bestelling van', async () => {
  const offers = all('SELECT id, provider_id FROM offers');
  const annaOffer = offers.find((o) => o.provider_id === ctx.annaId).id;
  assert.equal((await outsider.post(`${ctx.requestUrl}/kies`, { form: { offerte: annaOffer } })).status, 404);
  assert.equal((await anna.post(`${ctx.requestUrl}/kies`, { form: { offerte: annaOffer } })).status, 400, 'aanbieder kan zichzelf niet kiezen');

  // Eerst Bob kiezen maar niet betalen, dan toch Anna: de eerste keuze vervalt.
  const bobPay = (await customer.post(`${ctx.requestUrl}/kies`, { form: { offerte: offers.find((o) => o.provider_id === ctx.bobId).id } })).headers.get('location');
  const payUrl = (await customer.post(`${ctx.requestUrl}/kies`, { form: { offerte: annaOffer } })).headers.get('location');
  assert.equal(get('SELECT status FROM payments WHERE reference = ?', bobPay.split('/').pop()).status, 'cancelled');
  assert.equal(get('SELECT status FROM requests WHERE id = ?', ctx.requestId).status, 'open', 'zonder betaling blijft de aanvraag open');

  await customer.post(payUrl, { form: { methode: 'ideal' } });
  const order = get(`SELECT * FROM orders WHERE request_id = ? AND status != 'cancelled'`, ctx.requestId);
  ctx.orderId = order.id;
  assert.equal(order.status, 'printing', 'de aanbieder zei met zijn offerte al ja');
  assert.equal(order.provider_id, ctx.annaId);
  assert.equal(order.total_cents, 2200);
  assert.equal(order.fee_cents, 220);
  assert.equal(order.payout_cents, 1980);
  assert.equal(order.material, 'PETG');
  assert.equal(order.quantity, 2);
  assert.equal(get('SELECT status FROM requests WHERE id = ?', ctx.requestId).status, 'accepted');
  assert.deepEqual(all('SELECT status FROM offers ORDER BY provider_id').map((o) => o.status), ['accepted', 'declined']);

  // Foto en bestand: nu alleen nog voor de gekozen aanbieder.
  assert.equal((await anna.get(`/bijlagen/${ctx.photo}`)).status, 200);
  assert.equal((await bob.get(`/bijlagen/${ctx.photo}`)).status, 404);
  assert.equal((await bob.get(`/bestellingen/${order.id}`)).status, 404);
  const page = await (await anna.get(`/bestellingen/${order.id}`)).text();
  assert.ok(page.includes('stuur van 31,8 mm') && page.includes('Karin Klant') && page.includes('knop.stl'));
});

test('opleveren met foto, probleem melden, opnieuw opleveren en ontvangen', async () => {
  const id = ctx.orderId;
  const act = (client, form) => client.post(`/bestellingen/${id}/actie`, { form });
  const status = () => get('SELECT status FROM orders WHERE id = ?', id).status;

  const deliveryPhoto = await anna.photo();
  await act(anna, { actie: 'ship', foto: deliveryPhoto, toelichting: 'Vanavond ben ik thuis.' });
  assert.equal(status(), 'shipped');
  assert.equal(get('SELECT kind, order_id FROM attachments WHERE token = ?', deliveryPhoto).kind, 'delivery');
  assert.equal((await customer.get(`/bijlagen/${deliveryPhoto}`)).status, 200);
  assert.ok((await (await customer.get(`/bestellingen/${id}`)).text()).includes(`/bijlagen/${deliveryPhoto}`), 'klant ziet de foto van de print');

  await act(anna, { actie: 'problem', reden: 'Ik meld zelf een probleem.' });
  await act(customer, { actie: 'problem', reden: 'kort' });
  assert.equal(status(), 'shipped', 'zonder uitleg of door de aanbieder: geen probleemmelding');

  const problemPhoto = await customer.photo();
  await act(customer, { actie: 'problem', reden: 'De beugel past niet om mijn stuur.', foto: problemPhoto });
  assert.equal(status(), 'printing');
  assert.equal(get('SELECT status FROM payments WHERE order_id = ?', id).status, 'paid', 'betaling blijft vaststaan');
  assert.ok((await (await anna.get(`/bestellingen/${id}`)).text()).includes(`/bijlagen/${problemPhoto}`));
  await act(customer, { actie: 'complete' });
  assert.equal(status(), 'printing', 'ontvangst bevestigen kan pas na een nieuwe oplevering');

  await act(anna, { actie: 'ship' });
  await act(customer, { actie: 'complete' });
  assert.equal(status(), 'completed');
  const events = all('SELECT body FROM messages WHERE order_id = ? AND sender_id IS NULL ORDER BY id', id).map((m) => m.body);
  assert.ok(events.some((e) => e.includes('Probleem gemeld')) && events.at(-1).includes('ontvangen'));
});

test('geen reactie van de klant: na een week vanzelf afgerond', async () => {
  await customer.post('/aanvraag', { form: { omschrijving: 'Tweede aanvraag voor de automatische afronding.', plaats: 'Utrecht', levering: 'pickup' } });
  const requestId = get('SELECT MAX(id) AS id FROM requests').id;
  await bob.post(`/aanvragen/${requestId}/offerte`, { form: { prijs: '12', levertijd: '3', materiaal: 'PLA', bericht: 'Dat print ik graag voor je.' } });
  const payUrl = (await customer.post(`/aanvragen/${requestId}/kies`, { form: { offerte: get('SELECT id FROM offers WHERE request_id = ?', requestId).id } })).headers.get('location');
  await customer.post(payUrl, { form: { methode: 'ideal' } });
  const id = get('SELECT id FROM orders WHERE request_id = ?', requestId).id;
  assert.equal((await bob.get(`/bestellingen/${id}/bestand`)).status, 404, 'aanvraag zonder bestand heeft niets te downloaden');
  assert.equal((await bob.get(`/bestellingen/${id}`)).status, 200);
  await bob.post(`/bestellingen/${id}/actie`, { form: { actie: 'ship' } });

  // Ophalen: de termijn begint pas als de aanbieder meldt dat de klant de print heeft.
  run(`UPDATE orders SET shipped_at = datetime('now', '-30 days') WHERE id = ?`, id);
  assert.equal(autoComplete(), 0, 'nog niet opgehaald: geen automatische afronding');
  await customer.post(`/bestellingen/${id}/actie`, { form: { actie: 'handover' } });
  assert.equal(get('SELECT handed_over_at FROM orders WHERE id = ?', id).handed_over_at, null, 'alleen de aanbieder meldt het ophalen');
  await bob.post(`/bestellingen/${id}/actie`, { form: { actie: 'handover' } });
  assert.equal(autoComplete(), 0, 'te vroeg');
  run(`UPDATE orders SET handed_over_at = datetime('now', ?) WHERE id = ?`, `-${RELEASE.pickupHours + 1} hours`, id);
  assert.equal(autoComplete(), 1);
  assert.equal(get('SELECT status FROM orders WHERE id = ?', id).status, 'completed');
  assert.equal(autoComplete(), 0);
});

test('directe bestelling: extra details en foto gaan mee naar de aanbieder', async () => {
  const token = (await (await customer.post('/api/modellen?naam=haak.stl', { body: sampleStl() })).json()).token;
  const photo = await customer.photo();
  const form = { model: token, aanbieder: ctx.annaId, materiaal: 'PLA', kwaliteit: 'standard', vulling: '25', schaal: '100', aantal: '1', kleur: 'zwart', levering: 'pickup', rechten: '1' };
  assert.equal((await customer.post('/bestellen', { form: { ...form, deadline: '1999-01-01' } })).status, 400);
  const payUrl = (await customer.post('/bestellen', { form: { ...form, past: 'haak van 5 mm', afwerking: 'glad', belasting: 'onzin', foto: photo } })).headers.get('location');
  await customer.post(payUrl, { form: { methode: 'ideal' } });
  const order = get('SELECT * FROM orders ORDER BY id DESC LIMIT 1');
  assert.deepEqual(JSON.parse(order.brief), { fit: 'haak van 5 mm', finish: 'glad' });
  const page = await (await anna.get(`/bestellingen/${order.id}`)).text();
  assert.ok(page.includes('haak van 5 mm') && page.includes('Zo glad mogelijk') && page.includes(`/bijlagen/${photo}`));
});
