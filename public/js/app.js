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

// Afrekenen: adresveld en totaalprijs volgen de gekozen levering.
const checkout = document.getElementById('checkout');
if (checkout) {
  const eur = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
  const printCents = Number(document.getElementById('price').dataset.print);
  const address = document.getElementById('address-field');

  const update = () => {
    const chosen = checkout.querySelector('input[name="levering"]:checked');
    const fee = Number(chosen?.dataset.fee || 0);
    const shipping = chosen?.value === 'shipping';
    address.hidden = !shipping;
    address.querySelector('textarea').required = shipping;
    document.getElementById('price-delivery').textContent = shipping ? 'Verzenden' : 'Ophalen';
    document.getElementById('price-shipping').textContent = fee ? eur.format(fee / 100) : 'gratis';
    document.getElementById('price-total').textContent = eur.format((printCents + fee) / 100);
  };
  checkout.addEventListener('change', update);
  update();
}
