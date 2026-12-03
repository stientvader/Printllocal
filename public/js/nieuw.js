// Pagina "Nieuwe printopdracht": model inlezen, direct een prijs tonen en
// ondertussen het bestand op de achtergrond uploaden.

import { analyzeMesh, MeshError } from '/shared/mesh.js';
import { MATERIALS, QUALITIES, INFILLS, PURPOSES, matchingPurpose } from '/shared/estimate.js';
import { createViewer } from '/js/viewer.js';

const cfg = JSON.parse(document.getElementById('cfg').textContent);
const el = (id) => document.getElementById(id);
const pick = el('pick');
const work = el('work');
const errorBox = el('error');
const form = el('opts');
const offers = el('offers');
const fileInput = el('file');
const drop = el('drop');
const viewer = createViewer(el('viewer'));

const state = {
  file: null,
  metrics: null, // meting uit de browser, voor de prijs zolang de upload loopt
  token: null, // sleutel van het geüploade model op de server
  upload: null, // Promise<token>
  request: 0,
};

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = !message;
  if (message) errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function useFile(file, token = null) {
  showError('');
  if (!/\.(stl|obj)$/i.test(file.name)) return showError('Kies een STL- of OBJ-bestand.');
  if (file.size > cfg.maxBytes) return showError(`Dit bestand is te groot (max. ${cfg.maxBytes / 1048576} MB).`);

  let mesh;
  try {
    mesh = analyzeMesh(await file.arrayBuffer(), file.name);
  } catch (err) {
    return showError(err instanceof MeshError ? err.message : 'Dit bestand kan niet worden gelezen.');
  }

  state.file = file;
  state.metrics = { volume: mesh.volume, area: mesh.area, size: mesh.size, support: mesh.support };
  state.token = token;
  el('fname').textContent = file.name;
  pick.hidden = true;
  work.hidden = false;
  viewer?.show(mesh.positions);

  state.upload = token ? Promise.resolve(token) : upload(file);
  state.upload.catch(() => {}); // de fout tonen we pas als de klant een aanbieder kiest
  refresh();
}

function upload(file) {
  const box = el('upload-state');
  const bar = el('upload-bar');
  const text = el('upload-text');
  box.hidden = false;
  bar.style.width = '0';
  text.textContent = 'Bestand uploaden…';

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/modellen?naam=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) bar.style.width = `${(e.loaded / e.total) * 100}%`;
    };
    xhr.onload = () =>
      xhr.status === 201 && xhr.response?.token
        ? resolve(xhr.response.token)
        : reject(new Error(xhr.response?.error || 'Uploaden is mislukt. Probeer het opnieuw.'));
    xhr.onerror = () => reject(new Error('Uploaden is mislukt. Controleer je verbinding en probeer het opnieuw.'));
    xhr.send(file);
  }).then(
    (token) => {
      if (state.file !== file) return token; // intussen is een ander bestand gekozen
      state.token = token;
      box.hidden = true;
      // Zo blijft het model staan na verversen of teruggaan vanaf het afrekenen.
      history.replaceState(null, '', `/nieuw?model=${token}`);
      return token;
    },
    (err) => {
      if (state.file === file) text.textContent = err.message;
      throw err;
    },
  );
}

/** Het token van het geüploade model; probeert de upload opnieuw als die eerder mislukte. */
async function uploadedToken() {
  try {
    return await state.upload;
  } catch {
    state.upload = upload(state.file);
    return state.upload;
  }
}

const check = (name, value) => {
  const input = form.querySelector(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
};

/** Een gekozen doel zet materiaal, kwaliteit en vulling. */
function applyPurpose(key) {
  const p = PURPOSES[key];
  if (!p) return;
  check('materiaal', p.material);
  check('kwaliteit', p.quality);
  check('vulling', p.infill);
}

/** Houdt het gekozen doel en het advies in lijn met de instellingen eronder. */
function syncPurpose() {
  const current = { material: form.elements.materiaal.value, quality: form.elements.kwaliteit.value || 'standard', infill: form.elements.vulling.value || 25 };
  const chosen = form.querySelector('input[name="doel"]:checked');
  const key = matchingPurpose(current, chosen?.value);
  for (const input of form.querySelectorAll('input[name="doel"]')) input.checked = input.value === key;

  const material = MATERIALS[current.material];
  const advice = el('advice');
  if (key) {
    advice.replaceChildren('Ons advies: ', Object.assign(document.createElement('strong'), { textContent: material.label }), ` · ${PURPOSES[key].why}`);
  } else {
    const detail = material.tech === 'RESIN' ? '' : `, ${QUALITIES[current.quality].label.toLowerCase()}, ${INFILLS.find((i) => i.value === Number(current.infill))?.label.toLowerCase()} gevuld`;
    advice.replaceChildren('Eigen instellingen: ', Object.assign(document.createElement('strong'), { textContent: material.label }), detail);
  }
}

function syncResin(material) {
  const resin = MATERIALS[material]?.tech === 'RESIN';
  el('fdm-quality').disabled = resin;
  el('fdm-infill').disabled = resin;
  el('resin-note').hidden = !resin;
}

async function refresh() {
  if (!state.metrics) return;
  syncResin(form.elements.materiaal.value);
  syncPurpose();
  const data = Object.fromEntries(new FormData(form));
  const body = { ...data, sorteer: el('sort').value, ...(state.token ? { model: state.token } : { metrics: state.metrics }) };

  const id = ++state.request;
  offers.setAttribute('aria-busy', 'true');
  let message = 'De prijzen kunnen nu niet worden opgehaald. Controleer je verbinding.';
  try {
    const res = await fetch('/api/offertes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json();
    if (id !== state.request) return; // er is al een nieuwere aanvraag onderweg
    if (res.ok) {
      el('s-size').textContent = out.size;
      el('offers-title').textContent = out.title;
      offers.innerHTML = out.html; // door de server opgebouwd en ge-escapet
      offers.removeAttribute('aria-busy');
      return;
    }
    message = out.error || message;
  } catch {
    if (id !== state.request) return;
  }
  el('offers-title').textContent = 'Aanbieders';
  offers.replaceChildren(Object.assign(document.createElement('div'), { className: 'notice notice-error', textContent: message }));
  offers.removeAttribute('aria-busy');
}

let timer;
const refreshSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 200);
};

// ---------------------------------------------------------------- gebeurtenissen

fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) useFile(fileInput.files[0]);
  fileInput.value = '';
});

el('change').addEventListener('click', () => fileInput.click());

el('sample').addEventListener('click', async (e) => {
  e.target.disabled = true;
  try {
    const res = await fetch(cfg.sampleUrl);
    if (!res.ok) throw new Error();
    await useFile(new File([await res.blob()], cfg.sampleUrl.split('/').pop()));
  } catch {
    showError('Het voorbeeldmodel kan niet worden geladen.');
  }
  e.target.disabled = false;
});

for (const type of ['dragenter', 'dragover']) {
  drop.addEventListener(type, (e) => {
    e.preventDefault();
    drop.classList.add('is-drag');
  });
}
for (const type of ['dragleave', 'drop']) drop.addEventListener(type, () => drop.classList.remove('is-drag'));
// Een bestand dat naast het vak wordt losgelaten mag de pagina niet vervangen.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (file) useFile(file);
});

form.addEventListener('input', (e) => {
  if (e.target.name === 'doel') applyPurpose(e.target.value);
  refreshSoon();
});
syncPurpose();
form.addEventListener('submit', (e) => e.preventDefault());
el('sort').addEventListener('change', refresh);

const citySelect = form.elements.plaats;
try {
  if (!citySelect.value) citySelect.value = localStorage.getItem('plaats') || '';
  citySelect.addEventListener('change', () => localStorage.setItem('plaats', citySelect.value));
} catch {} // opslag geblokkeerd: dan onthouden we de plaats niet

// "Vraag offertes aan" neemt het geüploade model mee naar de aanvraag.
document.addEventListener('click', async (e) => {
  const link = e.target.closest('[data-request-link]');
  if (!link || !state.file) return;
  e.preventDefault();
  try {
    location.href = `/aanvraag?model=${await uploadedToken()}`;
  } catch {
    location.href = '/aanvraag';
  }
});

offers.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-choose]');
  if (!button) return;
  const label = button.textContent;
  button.disabled = true;
  if (!state.token) button.textContent = 'Uploaden…';
  try {
    const query = new URLSearchParams(new FormData(form));
    query.delete('plaats');
    query.set('model', await uploadedToken());
    query.set('aanbieder', button.dataset.choose);
    location.href = `/bestellen?${query}`;
  } catch (err) {
    showError(err.message);
    button.disabled = false;
    button.textContent = label;
  }
});

// Terug vanaf het afrekenen (bfcache): knoppen weer bruikbaar maken.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refresh();
});

// Model uit de link (?model=…): bestand ophalen voor het 3D-voorbeeld.
if (cfg.model) {
  try {
    const res = await fetch(`/api/modellen/${cfg.model.token}/bestand`);
    if (!res.ok) throw new Error();
    await useFile(new File([await res.blob()], cfg.model.filename), cfg.model.token);
  } catch {
    pick.hidden = false;
    showError('Dit model kan niet meer worden geladen. Upload het opnieuw.');
  }
}
