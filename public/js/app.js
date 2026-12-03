// Kleine verbeteringen die op elke pagina gelden. Alles werkt ook zonder dit bestand.

// Bevestiging bij onomkeerbare acties: <button data-confirm="Weet je het zeker?">
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-confirm]');
  if (target && !confirm(target.dataset.confirm)) e.preventDefault();
});

// Dubbel klikken mag geen dubbele bestelling of betaling opleveren.
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented) return;
  for (const button of e.target.querySelectorAll('button')) setTimeout(() => (button.disabled = true));
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) for (const button of document.querySelectorAll('button:disabled')) button.disabled = false;
});

// Aanbiederslijst: plaats kiezen ververst de lijst meteen.
document.querySelector('form[action="/aanbieders"] select')?.addEventListener('change', (e) => e.target.form.submit());

// Adresveld alleen bij verzenden; bij afrekenen volgt ook de totaalprijs de gekozen levering.
const address = document.getElementById('address-field');
if (address) {
  const form = address.closest('form');
  const price = document.getElementById('price');
  const eur = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });

  const update = () => {
    const chosen = form.querySelector('input[name="levering"]:checked');
    const shipping = chosen?.value === 'shipping';
    const pkg = form.querySelector('input[name="pakket"]:checked');
    const fee = shipping ? Number(pkg?.dataset.fee ?? chosen?.dataset.fee ?? 0) : 0;
    const packageField = document.getElementById('package-field');
    if (packageField) packageField.hidden = !shipping;
    address.hidden = !shipping;
    address.querySelector('textarea').required = shipping;
    if (!price) return;
    document.getElementById('price-delivery').textContent = shipping ? 'Verzenden' : 'Ophalen';
    document.getElementById('price-shipping').textContent = fee ? eur.format(fee / 100) : 'gratis';
    document.getElementById('price-total').textContent = eur.format((Number(price.dataset.print) + fee) / 100);
  };
  form.addEventListener('change', update);
  update();
}

// Foto's: meteen uploaden en als miniatuur tonen; het formulier stuurt alleen de sleutels mee.
for (const box of document.querySelectorAll('[data-photos]')) {
  const list = box.querySelector('[data-photo-list]');
  const add = list.querySelector('.photo-add');
  const input = add.querySelector('input');
  const error = box.querySelector('[data-photo-error]');
  const MAX = 4;

  input.addEventListener('change', async () => {
    error.textContent = '';
    for (const file of [...input.files]) {
      if (list.querySelectorAll('.photo').length >= MAX) {
        error.textContent = `Maximaal ${MAX} foto's.`;
        break;
      }
      add.classList.add('is-busy');
      try {
        const res = await fetch('/api/bijlagen', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error);
        const item = document.createElement('span');
        item.className = 'photo';
        const img = Object.assign(document.createElement('img'), { src: `/bijlagen/${out.token}`, alt: 'Foto' });
        const hidden = Object.assign(document.createElement('input'), { type: 'hidden', name: 'foto', value: out.token });
        const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'photo-remove', textContent: '×' });
        remove.setAttribute('aria-label', 'Foto verwijderen');
        remove.addEventListener('click', () => item.remove());
        item.append(img, hidden, remove);
        list.insertBefore(item, add);
      } catch (err) {
        error.textContent = err.message || 'Uploaden is mislukt. Probeer het opnieuw.';
      }
      add.classList.remove('is-busy');
    }
    input.value = '';
  });
}

// Offerte: laat de aanbieder zien wat hij overhoudt na de commissie.
const eurNl = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
const amount = (value) => Number(String(value).replace(/[€\s]/g, '').replace(',', '.'));
for (const input of document.querySelectorAll('input[data-net]')) {
  const out = input.form.querySelector('[data-net-out]');
  const update = () => {
    const price = amount(input.value);
    out.textContent = price > 0 ? `Jij ontvangt ${eurNl.format(price * (1 - Number(input.dataset.net) / 100))} na ${input.dataset.net}% commissie.` : '';
  };
  input.addEventListener('input', update);
  update();
}

// Tarieven: het voorbeeld rekent mee terwijl de aanbieder typt.
const example = document.querySelector('[data-rate-example]');
if (example) {
  const form = example.closest('form');
  const d = example.dataset;
  const update = () => {
    const hourly = amount(form.elements.uurtarief.value);
    const startup = amount(form.elements.starttarief.value);
    if (!(hourly >= 0) || !(startup >= 0)) return;
    const total = (Number(d.grams) * Number(d.kg)) / 100000 + Number(d.hours) * hourly + startup;
    example.querySelector('[data-ex-total]').textContent = eurNl.format(total);
    example.querySelector('[data-ex-net]').textContent = eurNl.format(total * (1 - Number(d.pct) / 100));
  };
  form.addEventListener('input', update);
}
