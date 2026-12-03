import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'printllocal-seed-'));

const { seed, DEMO_ACCOUNTS, DEMO_PASSWORD } = await import('../src/seed.js');
const { get, all } = await import('../src/db.js');
const { verifyPassword } = await import('../src/services/auth.js');
const { listProviders } = await import('../src/services/providers.js');

test.after(() => fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }));

test('voorbeelddata: compleet, consistent en maar één keer aangemaakt', async () => {
  assert.equal(await seed(), true);
  assert.equal(await seed(), false);

  assert.equal(listProviders().length, 7);
  assert.equal(get('SELECT COUNT(*) AS n FROM reviews').n, 11);
  assert.deepEqual(
    all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status ORDER BY status').map((r) => `${r.status}:${r.n}`),
    ['completed:11', 'paid:1', 'printing:1', 'shipped:1'],
  );
  // Elke bestelling klopt intern en heeft een betaalde betaling.
  for (const o of all('SELECT * FROM orders')) {
    assert.equal(o.total_cents, o.material_cents + o.machine_cents + o.startup_cents + o.shipping_cents);
    assert.equal(o.payout_cents, o.total_cents - o.shipping_cents - o.fee_cents);
    assert.equal(get('SELECT status FROM payments WHERE order_id = ?', o.id).status, 'paid');
  }
});

test('alleen de demo-accounts hebben het demo-wachtwoord', async () => {
  for (const user of all('SELECT email, password_hash FROM users')) {
    const isDemo = DEMO_ACCOUNTS.some((a) => a.email === user.email);
    assert.equal(await verifyPassword(DEMO_PASSWORD, user.password_hash), isDemo, user.email);
  }
});
