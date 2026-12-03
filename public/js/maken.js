// Configurator: sjabloon kiezen, maten invullen, direct 3D-voorbeeld en prijs; bij "kiezen"
// wordt het model als STL geüpload en gaat de klant verder in de gewone bestelstroom.

import { TEMPLATES, toStl } from '/shared/parts.js';
import { measurePositions, MeshError } from '/shared/mesh.js';
import { createViewer } from '/js/viewer.js';

const cfg = JSON.parse(document.getElementById('maker-cfg').textContent);
const form = document.getElementById('maker');
const viewer = createViewer(document.getElementById('viewer'));
const el = (id) => document.getElementById(id);
const eur = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });

const current = () => form.querySelector('input[name="sjabloon"]:checked').value;
const fieldset = (key) => form.querySelector(`.params[data-template="${key}"]`);

function values(key) {
  const out = {};
  for (const input of fieldset(key).querySelectorAll('input[type="number"]')) out[input.dataset.param] = Number(input.value);
  return out;
}

function showError(message) {
  el('maker-error').textContent = message;
  el('maker-error').hidden = !message;
}

let positions = null;
let metrics = null;
let request = 0;

async function update() {
  const key = current();
  for (const fs of form.querySelectorAll('.params')) fs.hidden = fs.dataset.template !== key;
  showError('');
  try {
    positions = TEMPLATES[key].build(values(key));
    const m = measurePositions(positions);
    metrics = { volume: m.volume, area: m.area, size: m.size, support: m.support };
  } catch (err) {
    positions = metrics = null;
    showError(err instanceof MeshError ? err.message : 'Deze maten kloppen niet samen. Pas ze aan.');
    return;
  }
  viewer?.show(positions);
  el('m-size').textContent = `${metrics.size.map((d) => eur.format(d)).join(' × ')} mm`;

  const p = cfg.purposes[cfg.templates[key].purpose];
  const id = ++request;
  try {
    const res = await fetch('/api/offertes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metrics, materiaal: p.material, kwaliteit: p.quality, vulling: p.infill, schaal: 100, aantal: 1, plaats: form.elements.plaats.value, levering: 'pickup', sorteer: 'prijs' }),
    });
    const out = await res.json();
    if (id === request) el('m-price').textContent = res.ok ? `· ${out.title}` : '';
  } catch {
    if (id === request) el('m-price').textContent = '';
  }
}

let timer;
const updateSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(update, 120);
};

// Schuif en getal houden elkaar bij.
form.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.param) {
    for (const twin of t.closest('.param').querySelectorAll(`input[data-param="${t.dataset.param}"]`)) if (twin !== t) twin.value = t.value;
  }
  updateSoon();
});

el('maker-order').addEventListener('click', async (e) => {
  if (!positions) return;
  const button = e.currentTarget;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Even geduld…';
  const key = current();
  const v = values(key);
  const name = `${cfg.templates[key].label.toLowerCase()}-${Object.values(v).slice(0, 3).map((n) => String(n).replace('.', ',')).join('x')}mm.stl`;
  try {
    const res = await fetch(`/api/modellen?naam=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: toStl(positions, name) });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    const p = cfg.purposes[cfg.templates[key].purpose];
    const q = new URLSearchParams({ model: out.token, doel: cfg.templates[key].purpose, materiaal: p.material, kwaliteit: p.quality, vulling: p.infill, schaal: 100, aantal: 1 });
    if (form.elements.plaats.value) q.set('plaats', form.elements.plaats.value);
    location.href = `/nieuw?${q}`;
  } catch (err) {
    showError(err.message || 'Er ging iets mis. Probeer het opnieuw.');
    button.disabled = false;
    button.textContent = label;
  }
});

update();
