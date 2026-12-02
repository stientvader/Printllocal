import { Router, json as jsonBody } from 'express';
import { get } from '../db.js';
import { html, json, when, timeShort, dateShort } from '../html.js';
import { layout, icon, avatar, pageHead, emptyState } from '../views.js';
import { requireUser, rateLimit } from '../services/auth.js';
import {
  ensureConversation, conversationFor, addMessage, messagesAfter, markRead, listConversations,
} from '../services/chat.js';

export const router = Router();
router.use(['/berichten', '/api/berichten'], requireUser);

router.get('/berichten', (req, res) => {
  const conversations = listConversations(req.user.id);
  const body = html`
    ${pageHead('Berichten')}
    ${conversations.length
      ? html`<div class="card list-card">${conversations.map((c) => html`
          <a class="conversation${c.unread ? ' is-unread' : ''}" href="/berichten/${c.id}">
            ${avatar(c.otherName)}
            <div class="conversation-body">
              <div class="row-between"><strong>${c.otherName}</strong><span class="muted small">${when(c.updated_at)}</span></div>
              <div class="row-between"><span class="snippet">${c.last_body}</span>${c.unread ? html`<span class="badge-count">${c.unread}</span>` : ''}</div>
            </div>
          </a>`)}</div>`
      : emptyState('Nog geen berichten. Stel een aanbieder een vraag via zijn profiel, of plaats een opdracht.', '/aanbieders', 'Bekijk aanbieders')}`;
  res.send(layout(req, { title: 'Berichten', body, active: 'chat' }));
});

// Een klant opent zelf een gesprek met een aanbieder; andersom kan niet,
// zodat aanbieders geen willekeurige gebruikers kunnen aanschrijven.
router.post('/berichten/start', (req, res, next) => {
  const provider = get('SELECT id, user_id FROM providers WHERE id = ?', Number(req.body.aanbieder));
  if (!provider || provider.user_id === req.user.id) return next();
  res.redirect(303, `/berichten/${ensureConversation(req.user.id, provider.id)}`);
});

const present = (m, userId) => ({
  id: m.id,
  body: m.body,
  kind: m.sender_id === null ? 'system' : m.sender_id === userId ? 'mine' : 'theirs',
  time: timeShort(m.created_at),
  day: dateShort(m.created_at),
  orderId: m.order_id,
  requestId: m.request_id,
});

function fetchAndRead(conv, userId, afterId) {
  const messages = messagesAfter(conv.id, afterId);
  if (messages.length) markRead(conv, messages.at(-1).id);
  return messages.map((m) => present(m, userId));
}

export function bubble(m) {
  if (m.kind === 'system') {
    return html`<li class="msg msg-system" data-id="${m.id}">${m.orderId ? html`<a href="/bestellingen/${m.orderId}">${m.body}</a>` : m.requestId ? html`<a href="/aanvragen/${m.requestId}">${m.body}</a>` : m.body}</li>`;
  }
  return html`<li class="msg msg-${m.kind}" data-id="${m.id}"><p>${m.body}</p><time>${m.time}</time></li>`;
}

router.get('/berichten/:id', (req, res, next) => {
  const conv = conversationFor(req.user, Number(req.params.id));
  if (!conv) return next();
  const messages = fetchAndRead(conv, req.user.id, 0);

  let lastDay = '';
  const items = messages.map((m) => {
    const divider = m.day !== lastDay ? html`<li class="msg-day">${m.day}</li>` : '';
    lastDay = m.day;
    return html`${divider}${bubble(m)}`;
  });

  const body = html`
    <div class="chat">
      <header class="chat-head">
        <a class="back" href="/berichten" aria-label="Terug naar berichten">${icon('back')}</a>
        ${avatar(conv.otherName, 'sm')}
        <div><strong>${conv.otherName}</strong>
          <div class="meta">${conv.role === 'customer' ? html`<a href="/aanbieders/${conv.provider_id}">Bekijk profiel</a>` : 'Klant'}</div></div>
      </header>
      <ol class="chat-log" id="log" aria-live="polite">
        ${items.length ? items : html`<li class="msg-day" id="chat-empty">Stel je vraag aan ${conv.otherName}.</li>`}
      </ol>
      <form class="chat-form" id="chat-form" method="post" action="/berichten/${conv.id}">
        <textarea name="bericht" id="chat-input" rows="1" maxlength="2000" required placeholder="Schrijf een bericht…" aria-label="Bericht"></textarea>
        <button class="btn btn-primary btn-icon" aria-label="Versturen">${icon('send')}</button>
      </form>
    </div>
    <script type="application/json" id="chat-cfg">${json({ id: conv.id, lastId: messages.at(-1)?.id ?? 0 })}</script>`;
  res.send(layout(req, { title: conv.otherName, body, active: 'chat', scripts: ['/js/chat.js'], immersive: true }));
});

function send(req, conv) {
  const text = String(req.body?.bericht || '').trim().slice(0, 2000);
  if (!text) return 'Typ eerst een bericht.';
  if (!rateLimit(`msg:${req.user.id}`, 30, 60_000)) return 'Je verstuurt berichten te snel. Wacht even.';
  addMessage(conv.id, req.user.id, text);
  return null;
}

// Zonder JavaScript: gewoon formulier + redirect.
router.post('/berichten/:id', (req, res, next) => {
  const conv = conversationFor(req.user, Number(req.params.id));
  if (!conv) return next();
  send(req, conv);
  res.redirect(303, `/berichten/${conv.id}`);
});

// Met JavaScript: versturen en ophalen van nieuwe berichten (polling).
router.post('/api/berichten/:id', jsonBody({ limit: '10kb' }), (req, res, next) => {
  const conv = conversationFor(req.user, Number(req.params.id));
  if (!conv) return next();
  const error = send(req, conv);
  if (error) return res.status(400).json({ error });
  res.json({ ok: true });
});

router.get('/api/berichten/:id', (req, res, next) => {
  const conv = conversationFor(req.user, Number(req.params.id));
  if (!conv) return next();
  const after = Math.max(0, Number(req.query.na) || 0);
  const messages = fetchAndRead(conv, req.user.id, after);
  res.json({ messages: messages.map((m) => ({ id: m.id, html: String(bubble(m)) })) });
});
