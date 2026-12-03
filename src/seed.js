import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { get, all, run, uploadDir } from './db.js';
import { hashPassword } from './services/auth.js';
import { createOrder, payOrder, performAction, addReview } from './services/orders.js';
import { ensureConversation, addMessage } from './services/chat.js';
import { createRequest, submitOffer } from './services/requests.js';
import { recordSlicer } from './services/calibration.js';
import { analyzeMesh } from '../shared/mesh.js';
import { sampleStl } from './sample.js';

// Voorbeelddata voor de demo. Loopt via dezelfde functies als echte gebruikers
// (bestellen, betalen, accepteren, beoordelen), zodat de data altijd klopt met de regels.

export const DEMO_PASSWORD = 'demo1234';
export const DEMO_ACCOUNTS = [
  { email: 'klant@demo.nl', label: 'klant (Mila)' },
  { email: 'aanbieder@demo.nl', label: 'aanbieder (Sanne)' },
  { email: 'beheer@demo.nl', label: 'beheerder (Printllocal)' },
];

const PROVIDERS = [
  {
    owner: 'Sanne de Vries', email: 'aanbieder@demo.nl', name: "Sanne's Printhoek", city: 'Utrecht', daysAgo: 420,
    bio: 'Werktuigbouwkundige met twee printers op zolder. Ik denk graag mee over sterkte en oriëntatie van functionele onderdelen.',
    hourly: 150, startup: 250, lead: 2, pickup: 1, shipping: 1, shippingFee: 695,
    printers: [['Bambu Lab P1S', 'FDM', 256, 256, 256], ['Prusa MINI+', 'FDM', 180, 180, 180]],
    materials: [['PLA', 3800, 'zwart, wit, grijs, rood, blauw, groen'], ['PETG', 4200, 'zwart, wit, transparant'], ['TPU', 5500, 'zwart']],
  },
  {
    owner: 'Jeroen Bakker', email: 'jeroen@voorbeeld.nl', name: 'Jeroen 3D', city: 'Amersfoort', daysAgo: 260,
    bio: 'Hobbyprinter sinds 2019. Geen haast? Dan ben je bij mij voordelig uit.',
    hourly: 100, startup: 200, lead: 4, pickup: 1, shipping: 0, shippingFee: 695,
    printers: [['Creality Ender-3 V3', 'FDM', 220, 220, 250]],
    materials: [['PLA', 3000, 'zwart, wit, oranje'], ['PETG', 3500, 'zwart']],
  },
  {
    owner: 'Noor El Amrani', email: 'noor@voorbeeld.nl', name: 'Printstudio Noor', city: 'Amsterdam', daysAgo: 340,
    bio: 'Productontwerper. Filament voor prototypes en resin voor alles waar detail telt.',
    hourly: 200, startup: 350, lead: 3, pickup: 1, shipping: 1, shippingFee: 595,
    printers: [['Prusa MK4', 'FDM', 250, 210, 220], ['Elegoo Saturn 3', 'RESIN', 218, 122, 250]],
    materials: [['PLA', 4000, 'zwart, wit, grijs, rood, geel, blauw, groen, roze'], ['PETG', 4500, 'zwart, wit'], ['RESIN', 7000, 'grijs, zwart, transparant']],
  },
  {
    owner: 'Bram Hendriks', email: 'bram@voorbeeld.nl', name: 'Werkplaats Bram', city: 'Eindhoven', daysAgo: 300,
    bio: 'Zelfgebouwde printer met gesloten behuizing, dus ook ABS en ASA voor onderdelen die tegen warmte en zon moeten kunnen.',
    hourly: 175, startup: 300, lead: 3, pickup: 1, shipping: 1, shippingFee: 725,
    printers: [['Voron 2.4 (350)', 'FDM', 350, 350, 340]],
    materials: [['PLA', 3600, 'zwart, wit, grijs'], ['PETG', 4000, 'zwart, wit'], ['ABS', 4200, 'zwart'], ['ASA', 4500, 'zwart, wit, grijs']],
  },
  {
    owner: 'Lotte Visser', email: 'lotte@voorbeeld.nl', name: 'Miniatuurwerk Lotte', city: 'Groningen', daysAgo: 180,
    bio: 'Alleen resin. Miniaturen, sieraden en schaalmodellen met scherpe details.',
    hourly: 125, startup: 400, lead: 5, pickup: 0, shipping: 1, shippingFee: 550,
    printers: [['Elegoo Mars 4', 'RESIN', 153, 77, 165], ['Anycubic Photon Mono M5s', 'RESIN', 218, 123, 200]],
    materials: [['RESIN', 6000, 'grijs, wit, zwart']],
  },
  {
    owner: 'Daan Smit', email: 'daan@voorbeeld.nl', name: 'Groot Formaat Daan', city: 'Rotterdam', daysAgo: 150,
    bio: 'Voor prints die nergens anders passen: bouwvolume tot 42 × 42 × 50 cm.',
    hourly: 160, startup: 300, lead: 4, pickup: 1, shipping: 1, shippingFee: 895,
    printers: [['Anycubic Kobra 2 Max', 'FDM', 420, 420, 500], ['Bambu Lab A1', 'FDM', 256, 256, 256]],
    materials: [['PLA', 3400, 'zwart, wit, grijs, blauw'], ['PETG', 3900, 'zwart, transparant']],
  },
  {
    owner: 'Tim Mulder', email: 'tim@voorbeeld.nl', name: 'Tim print', city: 'Zwolle', daysAgo: 12,
    bio: 'Net begonnen als aanbieder. Kleine prints, snel klaar.',
    hourly: 120, startup: 150, lead: 2, pickup: 1, shipping: 1, shippingFee: 495,
    printers: [['Bambu Lab A1 mini', 'FDM', 180, 180, 180]],
    materials: [['PLA', 3200, 'zwart, wit, groen']],
  },
];

const CUSTOMERS = [
  ['Mila Jansen', 'klant@demo.nl', 'Utrecht'],
  ['Ruben Peters', 'ruben@voorbeeld.nl', 'Zeist'],
  ['Fatima Yilmaz', 'fatima@voorbeeld.nl', 'Amsterdam'],
  ['Koen de Boer', 'koen@voorbeeld.nl', 'Nieuwegein'],
  ['Eva Meijer', 'eva@voorbeeld.nl', 'Amersfoort'],
  ['Thomas Dekker', 'thomas@voorbeeld.nl', 'Rotterdam'],
];

// [klant, aanbieder, bestandsnaam, opties, dagen geleden, sterren, toelichting]
const HISTORY = [
  ['Ruben', 'Sanne', 'kabelgoot-klem.stl', { materiaal: 'PETG', schaal: 120, aantal: 4 }, 64, 5, 'Supersnel geprint en netjes afgewerkt. Kon het dezelfde week nog ophalen.'],
  ['Fatima', 'Sanne', 'tandwiel-wasmachine.stl', { materiaal: 'PETG', vulling: 100 }, 41, 5, 'Sanne dacht mee over de sterkte en adviseerde massief te printen. Werkt perfect.'],
  ['Koen', 'Sanne', 'telefoonhouder.stl', { schaal: 200 }, 23, 4, 'Prima print. De verzending duurde een dag langer dan gedacht.'],
  ['Eva', 'Jeroen', 'plantenlabel.stl', { aantal: 10, kwaliteit: 'draft' }, 55, 4, 'Goede prijs. De laagjes zijn zichtbaar, maar dat wist ik vooraf.'],
  ['Mila', 'Jeroen', 'kastknop.stl', { aantal: 6 }, 30, 5, 'Vriendelijk contact en de knoppen passen precies.'],
  ['Thomas', 'Noor', 'schaakstuk-toren.stl', { materiaal: 'RESIN' }, 47, 5, 'Resin met ontzettend veel detail. Aanrader.'],
  ['Ruben', 'Noor', 'behuizing-sensor.stl', { materiaal: 'PETG', kwaliteit: 'fine' }, 19, 5, 'Strak resultaat, precies op maat.'],
  ['Fatima', 'Bram', 'tuinslang-koppeling.stl', { materiaal: 'ASA', vulling: 50 }, 36, 5, 'ASA-onderdeel voor buiten, ligt al weken in de zon en is nog als nieuw.'],
  ['Koen', 'Bram', 'fietslamp-beugel.stl', { materiaal: 'ABS', schaal: 150 }, 12, 4, 'Stevig onderdeel. Communicatie mocht iets sneller.'],
  ['Eva', 'Lotte', 'hanger-vos.stl', { materiaal: 'RESIN', schaal: 60 }, 27, 5, 'Prachtige details, netjes verpakt verstuurd.'],
  ['Thomas', 'Daan', 'lampenkap.stl', { schaal: 600, kwaliteit: 'draft', vulling: 15 }, 16, 5, 'Grote print in één stuk, dat scheelt een hoop lijmwerk.'],
];

function storeSampleModel(userId, filename) {
  const file = sampleStl();
  const mesh = analyzeMesh(file, filename);
  const token = randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(uploadDir, `${token}.stl`), file);
  run(
    `INSERT INTO models (token, user_id, filename, format, size_bytes, triangles, volume_mm3, area_mm2, size_x, size_y, size_z, support_mm3)
     VALUES (?, ?, ?, 'stl', ?, ?, ?, ?, ?, ?, ?, ?)`,
    token, userId, filename, file.length, mesh.triangles, mesh.volume, mesh.area, ...mesh.size, mesh.support,
  );
  return token;
}

export async function seed() {
  if (get('SELECT 1 FROM users LIMIT 1')) return false;

  const demoHash = await hashPassword(DEMO_PASSWORD);
  const isDemo = (email) => DEMO_ACCOUNTS.some((a) => a.email === email);
  // Alleen de twee demo-accounts krijgen het bekende wachtwoord.
  const passwordFor = async (email) => (isDemo(email) ? demoHash : hashPassword(randomBytes(18).toString('base64url')));

  run('INSERT INTO users (email, name, password_hash, is_admin) VALUES (?, ?, ?, 1)', 'beheer@demo.nl', 'Printllocal Beheer', demoHash);

  const users = {}; // voornaam -> { id }
  const providers = {}; // voornaam -> provider-id

  for (const [name, email, city] of CUSTOMERS) {
    const id = run('INSERT INTO users (email, name, password_hash, city) VALUES (?, ?, ?, ?)', email, name, await passwordFor(email), city).lastInsertRowid;
    users[name.split(' ')[0]] = { id };
  }

  for (const p of PROVIDERS) {
    const userId = run('INSERT INTO users (email, name, password_hash, city) VALUES (?, ?, ?, ?)', p.email, p.owner, await passwordFor(p.email), p.city).lastInsertRowid;
    const id = run(
      `INSERT INTO providers (user_id, display_name, bio, city, hourly_rate_cents, startup_fee_cents, lead_time_days,
                              offers_pickup, offers_shipping, shipping_fee_cents, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`,
      userId, p.name, p.bio, p.city, p.hourly, p.startup, p.lead, p.pickup, p.shipping, p.shippingFee, `-${p.daysAgo} days`,
    ).lastInsertRowid;
    for (const pr of p.printers) run('INSERT INTO printers (provider_id, name, technology, build_x, build_y, build_z) VALUES (?, ?, ?, ?, ?, ?)', id, ...pr);
    for (const m of p.materials) run('INSERT INTO provider_materials (provider_id, material, price_per_kg_cents, colors) VALUES (?, ?, ?, ?)', id, ...m);
    const first = p.owner.split(' ')[0];
    users[first] = { id: userId };
    providers[first] = id;
  }

  const options = (o) => ({ material: o.materiaal ?? 'PLA', quality: o.kwaliteit ?? 'standard', infill: o.vulling ?? 25, scalePct: o.schaal ?? 100, quantity: o.aantal ?? 1, purpose: o.doel ?? '' });
  const colorOf = (providerId, material) => get('SELECT colors FROM provider_materials WHERE provider_id = ? AND material = ?', providerId, material).colors.split(',')[0].trim();

  function order(customer, provider, filename, opts, extra = {}) {
    const o = options(opts);
    const providerId = providers[provider];
    const p = get('SELECT offers_pickup FROM providers WHERE id = ?', providerId);
    const delivery = extra.delivery ?? (p.offers_pickup ? 'pickup' : 'shipping');
    const created = createOrder(users[customer], {
      token: storeSampleModel(users[customer].id, filename), providerId, options: o,
      color: colorOf(providerId, o.material), delivery,
      address: delivery === 'shipping' ? `${customer} · Voorbeeldstraat 12 · 1234 AB Voorbeeldstad` : '',
      note: extra.note ?? '', rights: true,
    });
    payOrder(created.reference, 'ideal');
    return created.id;
  }

  /** Zet een bestelling en alles wat erbij hoort een aantal dagen terug in de tijd. */
  function backdate(orderId, days) {
    const at = (offset) => `-${Math.max(0, days - offset)} days`;
    run(
      `UPDATE orders SET created_at = datetime('now', ?), paid_at = datetime('now', ?),
              accepted_at = CASE WHEN accepted_at IS NULL THEN NULL ELSE datetime('now', ?) END,
              shipped_at = CASE WHEN shipped_at IS NULL THEN NULL ELSE datetime('now', ?) END,
              completed_at = CASE WHEN completed_at IS NULL THEN NULL ELSE datetime('now', ?) END
        WHERE id = ?`,
      at(0), at(0), at(0.3), at(2), at(3), orderId,
    );
    run(`UPDATE reviews SET created_at = datetime('now', ?) WHERE order_id = ?`, at(3), orderId);
    run(`UPDATE messages SET created_at = datetime('now', ?) WHERE order_id = ?`, at(0), orderId);
  }

  for (const [customer, provider, filename, opts, days, stars, comment] of HISTORY) {
    const id = order(customer, provider, filename, opts);
    performAction(users[provider], id, 'accept');
    performAction(users[provider], id, 'ship', { tracking: `3SDEMO${String(id).padStart(7, '0')}` });
    performAction(users[customer], id, 'complete');
    addReview(users[customer], id, stars, comment);
    backdate(id, days);
  }

  // Een paar slicermetingen van afgeronde opdrachten, zodat het prijsmodel niet leeg begint.
  for (const [i, o] of all(`SELECT * FROM orders WHERE status = 'completed' AND model_id IS NOT NULL ORDER BY id LIMIT 8`).entries()) {
    const drift = [1.18, 1.1, 1.25, 1.05, 1.15, 1.3, 0.95, 1.2][i];
    recordSlicer(o, { slicer_gram: String(Math.round(o.weight_g * drift)), slicer_uur: '0', slicer_min: String(Math.round(o.print_minutes * (drift + 0.08))) });
  }

  // De historie is 'gelezen'; alleen wat hierna komt telt als nieuw bericht.
  run(`UPDATE conversations SET customer_read_id = (SELECT MAX(id) FROM messages), provider_read_id = (SELECT MAX(id) FROM messages)`);

  // Lopende bestellingen, zodat beide demo-accounts meteen iets te doen hebben.
  const shipped = order('Mila', 'Noor', 'sleutelhanger-initialen.stl', { aantal: 2 }, { delivery: 'shipping' });
  performAction(users.Noor, shipped, 'accept');
  performAction(users.Noor, shipped, 'ship', { tracking: '3SNOOR0012345' });
  backdate(shipped, 2);

  const printing = order('Mila', 'Sanne', 'tandwiel-keukenmachine.stl', { materiaal: 'PETG', vulling: 50, doel: 'stevig' }, { note: 'Het is een vervangend tandwiel voor mijn keukenmachine, dus het moet tegen een stootje kunnen.' });
  performAction(users.Sanne, printing, 'accept');
  backdate(printing, 1);
  const conversation = ensureConversation(users.Mila.id, providers.Sanne);
  addMessage(conversation, users.Sanne.id, 'Hoi Mila! Dan print ik hem met extra wanden, dat is sterker dan alleen meer vulling. Morgenavond is hij klaar.');
  addMessage(conversation, users.Mila.id, 'Top, dank je! Dan kom ik hem donderdag na het werk ophalen.');

  order('Koen', 'Sanne', 'wandhaak-fiets.stl', { schaal: 180, aantal: 2, vulling: 15, doel: 'binnen' }, { delivery: 'shipping', note: 'Graag in het zwart, hij komt in de schuur te hangen en moet een fiets van 18 kilo dragen.' });

  // Open aanvragen: één met offertes voor de demo-klant, één nieuwe voor de demo-aanbieder.
  const asProvider = (name) => ({ ...users[name], provider_id: providers[name] });
  const knob = createRequest(users.Mila, {
    omschrijving: 'Het draaiknopje van mijn vaatwasser is afgebroken.\nHet is ongeveer 3 cm breed en klikt op een asje van 6 mm. Ik heb geen tekening.',
    plaats: 'Utrecht', levering: 'pickup', doel: 'stevig', past: 'asje van 6 mm',
  });
  submitOffer(asProvider('Sanne'), knob, { prijs: '18,50', levertijd: '3', materiaal: 'PETG', kleur: 'wit', bericht: 'Ik teken het knopje na van een foto met een liniaal erbij en print het in PETG. Past het niet, dan maak ik het opnieuw.' });
  submitOffer(asProvider('Noor'), knob, { prijs: '24,00', levertijd: '4', materiaal: 'PETG', kleur: 'wit', bericht: 'Tekenen en printen inbegrepen. Stuur me de maten van het asje, dan maak ik eerst een pasmodel.' });
  createRequest(users.Ruben, {
    omschrijving: 'Houder voor een regenmeter aan het tuinhek.\nDe spijlen van het hek zijn 2 cm dik.',
    plaats: 'Zeist', levering: 'pickup', doel: 'buiten', past: 'spijl van 2 cm', budget: '20',
  });

  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log((await seed()) ? 'Voorbeelddata aangemaakt.' : 'De database bevat al gegevens; verwijder de map data/ om opnieuw te beginnen.');
}
