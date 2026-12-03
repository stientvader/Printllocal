// Gesprek: versturen zonder de pagina te herladen en elke paar seconden
// kijken of er nieuwe berichten zijn (polling, geen websockets nodig).

const cfg = JSON.parse(document.getElementById('chat-cfg').textContent);
const log = document.getElementById('log');
const form = document.getElementById('chat-form');
const input = document.getElementById('chat-input');

let lastId = cfg.lastId;
const page = document.scrollingElement;
const nearBottom = () => page.scrollHeight - page.scrollTop - window.innerHeight < 120;
const toBottom = () => page.scrollTo(0, page.scrollHeight);
toBottom();

async function fetchNew() {
  const res = await fetch(`/api/berichten/${cfg.id}?na=${lastId}`);
  if (!res.ok) return;
  const { messages } = await res.json();
  const stick = nearBottom();
  for (const m of messages) {
    if (m.id <= lastId) continue;
    log.insertAdjacentHTML('beforeend', m.html); // door de server ge-escapet
    lastId = m.id;
  }
  if (messages.length) {
    document.getElementById('chat-empty')?.remove();
    if (stick) toBottom();
  }
}

// Eén verzoek tegelijk, zodat berichten nooit dubbel of door elkaar binnenkomen.
let queue = Promise.resolve();
const poll = () => (queue = queue.then(fetchNew).catch(() => {}));

setInterval(() => {
  if (!document.hidden) poll();
}, 4000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) poll();
});

function autosize() {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight + 2}px`;
}
input.addEventListener('input', autosize);

// Enter verstuurt op een toetsenbord; op een telefoon geeft Enter een nieuwe regel.
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) {
    // Alleen spaties: veld leegmaken, zodat duidelijk is dat er nog niets staat.
    input.value = '';
    autosize();
    input.focus();
    return;
  }
  input.value = '';
  autosize();
  try {
    const res = await fetch(`/api/berichten/${cfg.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bericht: text }),
    });
    if (!res.ok) throw new Error((await res.json()).error);
    await poll();
    toBottom();
  } catch (err) {
    input.value = text; // niets kwijtraken als versturen mislukt
    autosize();
    alert(err.message || 'Je bericht kon niet worden verstuurd. Probeer het opnieuw.');
  }
});
