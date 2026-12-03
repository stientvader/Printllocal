// Doelvragen bij het uploaden en het materiaalvoorstel van de aanbieder:
// de klant beslist, en geld gaat alleen over bij akkoord.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'printllocal-voorstel-'));
process.env.DEMO = '0';

const { createApp } = await import('../src/app.js');
const { get, all } = await import('../src/db.js');
const { sampleStl } = await import('../src/sample.js');
const { parseOptions } = await import('../src/services/quotes.js');
const { PURPOSES, MATERIALS, INFILLS, QUALITIES, matchingPurpose } = await import('../shared/estimate.js');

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
  async request(method, url, { form, json, body } = {}) {
    const init = { method, redirect: 'manual', headers: { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } };
    if (form) init.body = new URLSearchParams(form);
    else if (json) { init.body = JSON.stringify(json); init.headers['content-type'] = 'application/json'; }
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

const provider = new Client();
const customer = new Client();
const outsider = new Client();
const ctx = {};

test('elk doel verwijst naar bestaande instellingen', () => {
  for (const [key, p] of Object.entries(PURPOSES)) {
    assert.ok(MATERIALS[p.material], key);
    assert.ok(QUALITIES[p.quality], key);
    assert.ok(INFILLS.some((i) => i.value === p.infill), key);
    assert.equal(matchingPurpose(p, key), key);
  }
});

test('het doel blijft alleen staan als de instellingen erbij passen', () => {
  const stevig = PURPOSES.stevig;
  const preset = { doel: 'stevig', materiaal: stevig.material, kwaliteit: stevig.quality, vulling: stevig.infill };
  assert.equal(parseOptions(preset).purpose, 'stevig');
  assert.equal(parseOptions({ ...preset, materiaal: 'PLA' }).purpose, '', 'ander materiaal = eigen instellingen');
  assert.equal(parseOptions({ ...preset, doel: 'bestaat-niet' }).purpose, '');
  assert.equal(parseOptions({ doel: 'detail', materiaal: 'RESIN' }).purpose, 'detail', 'bij resin tellen kwaliteit en vulling niet mee');
});

test('voorbereiding: aanbieder met drie materialen en een betaalde bestelling in PLA', async () => {
  await provider.register('Piet Printer', 'piet@example.com');
  await provider.post('/aanbieder/start', { form: { naam: 'Piets Printservice', plaats: 'Utrecht', bio: '' } });
  await provider.post('/aanbieder/printers', { form: { naam: 'Testprinter', techniek: 'FDM', x: '220', y: '220', z: '250' } });
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'PLA', prijs: '40', kleuren: 'zwart, wit' } });
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'ASA', prijs: '90', kleuren: 'zwart' } }); // duurder
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'ABS', prijs: '10', kleuren: '' } }); // goedkoper, geen kleuren
  await provider.post('/aanbieder/materialen', { form: { materiaal: 'RESIN', prijs: '60', kleuren: 'grijs' } }); // geen resinprinter
  await provider.post('/aanbieder/tarieven', { form: { uurtarief: '1,50', starttarief: '2,50', levertijd: '3', ophalen: '1', verzenden: '1' } });
  await provider.post('/aanbieder/beschikbaar', { form: { beschikbaar: '1' } });
  ctx.providerId = get('SELECT id FROM providers').id;

  await customer.register('Karin Klant', 'karin@example.com');
  await outsider.register('Otto Onbekend', 'otto@example.com');
  ctx.token = (await (await customer.post('/api/modellen?naam=tuinhaak.stl', { body: sampleStl() })).json()).token;

  ctx.order = async (extra = {}) => {
    const first = PURPOSES.binnen;
    const form = { model: ctx.token, aanbieder: ctx.providerId, doel: 'binnen', materiaal: first.material, kwaliteit: first.quality, vulling: first.infill, schaal: '300', aantal: '1', kleur: 'wit', levering: 'pickup', rechten: '1', ...extra };
    const payUrl = (await customer.post('/bestellen', { form })).headers.get('location');
    await customer.post(payUrl, { form: { methode: 'ideal' } });
    return get('SELECT * FROM orders ORDER BY id DESC LIMIT 1');
  };
  const order = await ctx.order();
  assert.equal(order.status, 'paid');
  assert.equal(order.purpose, 'binnen');
  ctx.id = order.id;
  ctx.paid = order.total_cents;

  const page = await (await provider.get(`/bestellingen/${ctx.id}`)).text();
  assert.ok(page.includes('Voor binnen'), 'aanbieder ziet waar het voor is');
  assert.ok(page.includes('value="ASA|zwart"') && page.includes('value="ABS|"'));
  assert.ok(!page.includes('value="RESIN|'), 'zonder passende printer geen voorstel in resin');
});

test('alleen de aanbieder kan een voorstel doen, en alleen een geldig', async () => {
  const propose = (client, voorstel, reden = 'ASA kan tegen zon en regen.') => client.post(`/bestellingen/${ctx.id}/voorstel`, { form: { voorstel, reden } });
  assert.equal((await propose(customer, 'ASA|zwart')).status, 400);
  assert.equal((await propose(outsider, 'ASA|zwart')).status, 404);
  assert.equal((await propose(provider, 'PLA|zwart')).status, 400, 'zelfde materiaal is geen voorstel');
  assert.equal((await propose(provider, 'PETG|zwart')).status, 400, 'materiaal dat hij niet aanbiedt');
  assert.equal((await propose(provider, 'RESIN|grijs')).status, 400, 'geen printer die het kan');
  assert.equal((await propose(provider, 'ASA|goud')).status, 400, 'kleur die hij niet heeft');
  assert.equal((await propose(provider, 'ASA|zwart', '')).status, 400, 'zonder uitleg');
  assert.equal(get('SELECT COUNT(*) AS n FROM proposals').n, 0);

  assert.equal((await propose(provider, 'ASA|zwart', '<i>PLA wordt zacht in de zon</i>')).status, 303);
  assert.equal((await propose(provider, 'ABS|')).status, 400, 'één voorstel tegelijk');
  ctx.proposal = get('SELECT * FROM proposals');
  assert.ok(ctx.proposal.total_cents > ctx.paid, 'ASA is hier duurder');
  assert.equal(get('SELECT status, material, total_cents FROM orders WHERE id = ?', ctx.id).material, 'PLA', 'bestelling zelf is nog ongewijzigd');
});

test('klant ziet het voorstel; duurder materiaal vraagt eerst een bijbetaling', async () => {
  const page = await (await customer.get(`/bestellingen/${ctx.id}`)).text();
  assert.ok(page.includes('stelt een ander materiaal voor'));
  assert.ok(page.includes('&lt;i&gt;PLA wordt zacht in de zon&lt;/i&gt;') && !page.includes('<i>PLA wordt zacht'));

  const answer = (client, antwoord) => client.post(`/bestellingen/${ctx.id}/voorstel/antwoord`, { form: { antwoord } });
  assert.equal((await answer(provider, 'akkoord')).status, 400, 'aanbieder kan zijn eigen voorstel niet goedkeuren');
  assert.equal((await answer(outsider, 'akkoord')).status, 404);

  const res = await answer(customer, 'akkoord');
  const payUrl = res.headers.get('location');
  assert.match(payUrl, /^\/betalen\/demo_/);
  const payment = get('SELECT * FROM payments WHERE proposal_id = ?', ctx.proposal.id);
  assert.equal(payment.amount_cents, ctx.proposal.total_cents - ctx.paid, 'alleen het verschil');
  assert.equal(get('SELECT material FROM orders WHERE id = ?', ctx.id).material, 'PLA', 'nog niets veranderd vóór de bijbetaling');
  assert.equal((await answer(customer, 'akkoord')).headers.get('location'), payUrl, 'geen tweede betaling voor hetzelfde voorstel');

  assert.equal((await outsider.post(payUrl, { form: { methode: 'ideal' } })).status, 404);
  assert.equal((await customer.get(payUrl)).status, 200);
  assert.equal((await customer.post(payUrl, { form: { methode: 'ideal' } })).status, 303);

  const order = get('SELECT * FROM orders WHERE id = ?', ctx.id);
  assert.equal(order.material, 'ASA');
  assert.equal(order.color, 'zwart');
  assert.equal(order.status, 'printing', 'akkoord op het voorstel is meteen de acceptatie');
  assert.equal(order.total_cents, ctx.proposal.total_cents);
  assert.equal(order.total_cents, order.material_cents + order.machine_cents + order.startup_cents + order.shipping_cents);
  assert.equal(order.payout_cents, order.total_cents - order.shipping_cents - order.fee_cents, 'verzendlabel is voor Printllocal');
  assert.equal(get(`SELECT SUM(amount_cents) AS s FROM payments WHERE order_id = ? AND status = 'paid'`, ctx.id).s, order.total_cents, 'betaald is precies de nieuwe prijs');
  assert.equal(get('SELECT status FROM proposals WHERE id = ?', ctx.proposal.id).status, 'accepted');
});

test('goedkoper materiaal: direct toegepast en het verschil terug', async () => {
  const order = await ctx.order();
  await provider.post(`/bestellingen/${order.id}/voorstel`, { form: { voorstel: 'ABS|', reden: 'ABS is taaier voor dit onderdeel.' } });
  const proposal = get(`SELECT * FROM proposals WHERE order_id = ?`, order.id);
  assert.ok(proposal.total_cents < order.total_cents);

  const res = await customer.post(`/bestellingen/${order.id}/voorstel/antwoord`, { form: { antwoord: 'akkoord' } });
  assert.equal(res.headers.get('location'), `/bestellingen/${order.id}`, 'geen betaalpagina');
  const after = get('SELECT * FROM orders WHERE id = ?', order.id);
  assert.equal(after.material, 'ABS');
  assert.equal(after.color, '');
  assert.equal(after.status, 'printing');
  const refund = get(`SELECT * FROM payments WHERE order_id = ? AND method = 'terugbetaling'`, order.id);
  assert.equal(refund.amount_cents, order.total_cents - proposal.total_cents);
  assert.equal(refund.status, 'refunded');
});

test('afwijzen of intrekken laat de bestelling ongemoeid', async () => {
  const order = await ctx.order();
  const propose = () => provider.post(`/bestellingen/${order.id}/voorstel`, { form: { voorstel: 'ASA|zwart', reden: 'Beter voor buiten.' } });
  const unchanged = () => {
    const now = get('SELECT material, total_cents, status FROM orders WHERE id = ?', order.id);
    assert.deepEqual({ ...now }, { material: 'PLA', total_cents: order.total_cents, status: 'paid' });
  };

  await propose();
  assert.equal((await customer.post(`/bestellingen/${order.id}/voorstel/antwoord`, { form: { antwoord: 'nee' } })).status, 303);
  unchanged();

  await propose();
  assert.equal((await customer.post(`/bestellingen/${order.id}/voorstel/intrekken`)).status, 400, 'alleen de aanbieder trekt in');
  assert.equal((await provider.post(`/bestellingen/${order.id}/voorstel/intrekken`)).status, 303);
  unchanged();
  assert.deepEqual(all('SELECT status FROM proposals WHERE order_id = ? ORDER BY id', order.id).map((p) => p.status), ['declined', 'withdrawn']);
});

test('voorstel vervalt als de aanbieder toch accepteert; een late bijbetaling gaat terug', async () => {
  const order = await ctx.order();
  await provider.post(`/bestellingen/${order.id}/voorstel`, { form: { voorstel: 'ASA|zwart', reden: 'Beter voor buiten.' } });
  const payUrl = (await customer.post(`/bestellingen/${order.id}/voorstel/antwoord`, { form: { antwoord: 'akkoord' } })).headers.get('location');

  await provider.post(`/bestellingen/${order.id}/actie`, { form: { actie: 'accept' } });
  assert.equal(get('SELECT status FROM proposals WHERE order_id = ?', order.id).status, 'withdrawn');
  assert.equal(get('SELECT status FROM payments WHERE reference = ?', payUrl.split('/').pop()).status, 'cancelled');

  await customer.post(payUrl, { form: { methode: 'ideal' } });
  const after = get('SELECT material, total_cents, status FROM orders WHERE id = ?', order.id);
  assert.deepEqual({ ...after }, { material: 'PLA', total_cents: order.total_cents, status: 'printing' });
  assert.equal(get(`SELECT COUNT(*) AS n FROM payments WHERE order_id = ? AND status = 'paid'`, order.id).n, 1, 'niets extra afgeschreven');
  assert.equal((await provider.post(`/bestellingen/${order.id}/voorstel`, { form: { voorstel: 'ASA|zwart', reden: 'Toch liever ASA.' } })).status, 400, 'na accepteren geen voorstel meer');
});
