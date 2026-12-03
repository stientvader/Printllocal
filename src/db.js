import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

export const uploadDir = path.join(config.dataDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, 'printllocal.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// Bedragen staan altijd in hele centen, tijden in UTC (datetime('now')).
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  hourly_rate_cents INTEGER NOT NULL DEFAULT 150,
  startup_fee_cents INTEGER NOT NULL DEFAULT 250,
  offers_pickup INTEGER NOT NULL DEFAULT 1,
  offers_shipping INTEGER NOT NULL DEFAULT 1,
  shipping_fee_cents INTEGER NOT NULL DEFAULT 695,
  available INTEGER NOT NULL DEFAULT 1,
  lead_time_days INTEGER NOT NULL DEFAULT 3,
  availability_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS printers (
  id INTEGER PRIMARY KEY,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  technology TEXT NOT NULL CHECK (technology IN ('FDM', 'RESIN')),
  build_x INTEGER NOT NULL,
  build_y INTEGER NOT NULL,
  build_z INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_materials (
  id INTEGER PRIMARY KEY,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  material TEXT NOT NULL,
  price_per_kg_cents INTEGER NOT NULL,
  colors TEXT NOT NULL DEFAULT '',
  UNIQUE (provider_id, material)
);

CREATE TABLE IF NOT EXISTS models (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id),
  filename TEXT NOT NULL,
  format TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  triangles INTEGER NOT NULL,
  volume_mm3 REAL NOT NULL,
  area_mm2 REAL NOT NULL,
  size_x REAL NOT NULL,
  size_y REAL NOT NULL,
  size_z REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  model_id INTEGER REFERENCES models(id),            -- leeg bij een aanvraag zonder bestand
  request_id INTEGER,                                -- gezet als de bestelling uit een aanvraag komt
  brief TEXT NOT NULL DEFAULT '{}',                   -- extra uitleg van de klant (JSON)
  customer_id INTEGER NOT NULL REFERENCES users(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id),
  printer_name TEXT NOT NULL DEFAULT '',
  material TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  quality TEXT NOT NULL,
  infill INTEGER NOT NULL,
  scale_pct INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  weight_g REAL NOT NULL,
  print_minutes INTEGER NOT NULL,
  material_cents INTEGER NOT NULL,
  machine_cents INTEGER NOT NULL,
  startup_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL,
  payout_cents INTEGER NOT NULL,
  delivery TEXT NOT NULL CHECK (delivery IN ('pickup', 'shipping')),
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment', 'paid', 'printing', 'shipped', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  accepted_at TEXT,
  shipped_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS orders_customer ON orders (customer_id);
CREATE INDEX IF NOT EXISTS orders_provider ON orders (provider_id);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  proposal_id INTEGER,                    -- bijbetaling voor een materiaalvoorstel
  psp TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'refunded', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);

-- Open aanvraag: de klant beschrijft wat hij nodig heeft, aanbieders sturen een offerte.
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL DEFAULT '{}',
  model_id INTEGER REFERENCES models(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  city TEXT NOT NULL DEFAULT '',
  delivery TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery IN ('pickup', 'shipping')),
  address TEXT NOT NULL DEFAULT '',
  budget_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES requests(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id),
  price_cents INTEGER NOT NULL,
  lead_days INTEGER NOT NULL,
  material TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined', 'withdrawn')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (request_id, provider_id)
);

-- Foto's bij een aanvraag, bestelling, oplevering of probleemmelding.
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  order_id INTEGER,
  request_id INTEGER,
  kind TEXT NOT NULL DEFAULT 'brief' CHECK (kind IN ('brief', 'delivery', 'problem')),
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Geschil: klant en aanbieder komen er niet uit, Printllocal beslist.
CREATE TABLE IF NOT EXISTS disputes (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  opened_by INTEGER NOT NULL REFERENCES users(id),
  customer_statement TEXT NOT NULL DEFAULT '',
  provider_statement TEXT NOT NULL DEFAULT '',
  customer_submitted_at TEXT,
  provider_submitted_at TEXT,
  deadline TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  decision TEXT CHECK (decision IN ('reprint', 'refund', 'partial', 'reject')),
  refund_cents INTEGER NOT NULL DEFAULT 0,
  decision_note TEXT NOT NULL DEFAULT '',
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS disputes_order ON disputes (order_id);

CREATE TABLE IF NOT EXISTS dispute_messages (
  id INTEGER PRIMARY KEY,
  dispute_id INTEGER NOT NULL REFERENCES disputes(id),
  user_id INTEGER REFERENCES users(id),     -- NULL = automatisch bericht
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Voorstel van de aanbieder om een bestelling in een ander materiaal te printen.
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  material TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  printer_name TEXT NOT NULL DEFAULT '',
  weight_g REAL NOT NULL,
  print_minutes INTEGER NOT NULL,
  material_cents INTEGER NOT NULL,
  machine_cents INTEGER NOT NULL,
  startup_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL,
  payout_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined', 'withdrawn')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS proposals_order ON proposals (order_id);

CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id),
  customer_read_id INTEGER NOT NULL DEFAULT 0,
  provider_read_id INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (customer_id, provider_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER REFERENCES users(id),   -- NULL = automatisch statusbericht
  order_id INTEGER REFERENCES orders(id),
  request_id INTEGER,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS messages_conversation ON messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id),
  customer_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS reviews_provider ON reviews (provider_id);
`);

// Kolommen die na de eerste versie zijn toegevoegd, voor databases die al bestonden.
function addColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('orders', 'purpose', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'request_id', 'INTEGER');
addColumn('orders', 'brief', "TEXT NOT NULL DEFAULT '{}'");
addColumn('messages', 'request_id', 'INTEGER');
addColumn('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');
addColumn('models', 'support_mm3', 'REAL NOT NULL DEFAULT 0');
db.exec(`CREATE TABLE IF NOT EXISTS calibration_samples (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id),
  material TEXT NOT NULL,
  has_support INTEGER NOT NULL,
  est_weight_g REAL NOT NULL,     -- schatting zonder correctie, voor alle stuks samen
  act_weight_g REAL NOT NULL,     -- volgens de slicer van de aanbieder
  est_minutes REAL NOT NULL,
  act_minutes REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
addColumn('orders', 'tracking_code', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'handed_over_at', 'TEXT');
addColumn('orders', 'problem_at', 'TEXT');
addColumn('orders', 'rights_confirmed', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'package', "TEXT NOT NULL DEFAULT ''");
addColumn('offers', 'package', "TEXT NOT NULL DEFAULT ''");
addColumn('requests', 'package', "TEXT NOT NULL DEFAULT ''");

// Een bestelling uit een aanvraag kan zonder 3D-bestand zijn. In oudere databases is
// orders.model_id nog verplicht; SQLite kan dat alleen aanpassen door de tabel opnieuw op te bouwen.
if (db.prepare('PRAGMA table_info(orders)').all().find((c) => c.name === 'model_id').notnull) {
  const ddl = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'`).get().sql;
  db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
  try {
    db.exec(ddl.replace(/CREATE TABLE "?orders"?/, 'CREATE TABLE orders_new').replace('model_id INTEGER NOT NULL', 'model_id INTEGER'));
    db.exec('INSERT INTO orders_new SELECT * FROM orders; DROP TABLE orders; ALTER TABLE orders_new RENAME TO orders;');
    db.exec('CREATE INDEX orders_customer ON orders (customer_id); CREATE INDEX orders_provider ON orders (provider_id); COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}
addColumn('payments', 'proposal_id', 'INTEGER');
// Wat de klant na een geschil terugkreeg (deels of helemaal), voor op de bestelpagina.
addColumn('orders', 'refunded_cents', 'INTEGER NOT NULL DEFAULT 0');
// Een nieuwe aanbieder gaat pas live als hij zijn tarieven zelf heeft gezien en opgeslagen.
addColumn('providers', 'rates_confirmed', 'INTEGER NOT NULL DEFAULT 1');

const statements = new Map();
function statement(sql) {
  let s = statements.get(sql);
  if (!s) statements.set(sql, (s = db.prepare(sql)));
  return s;
}

export const get = (sql, ...params) => statement(sql).get(...params);
export const all = (sql, ...params) => statement(sql).all(...params);
export const run = (sql, ...params) => statement(sql).run(...params);

let depth = 0;
/** Voert fn uit in één transactie; geneste aanroepen liften mee op de buitenste. */
export function tx(fn) {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}
