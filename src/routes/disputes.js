import { Router } from 'express';
import { html, money, dateShort, when } from '../html.js';
import { layout, icon, avatar, pageHead, errorBox, emptyState } from '../views.js';
import { photoPicker, photoStrip } from '../briefviews.js';
import { requireUser, requireAdmin } from '../services/auth.js';
import { flash } from '../flash.js';
import { ValidationError } from '../services/quotes.js';
import { attachmentsOf } from '../services/briefs.js';
import {
  getDisputeFor, disputeMessages, openNewDispute, submitStatement, postDisputeMessage, decideDispute, disputesForAdmin,
  DECISIONS, STATEMENT_HOURS,
} from '../services/disputes.js';
import { getOrderFor } from '../services/orders.js';
import { calibrationReport } from '../services/calibration.js';

export const router = Router();
router.use(['/geschillen', '/bestellingen/:id/geschil'], requireUser);
router.use('/beheer', requireAdmin);

const action = (handler, page) => (req, res, next) => {
  const id = Number(req.params.id);
  try {
    res.redirect(303, handler(req, id) || `/geschillen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    if (page) return page(req, res.status(400), id, err.message, next);
    flash(res, err.message, 'error');
    res.redirect(303, req.get('referer')?.startsWith(`${req.protocol}://${req.get('host')}/`) ? new URL(req.get('referer')).pathname : '/');
  }
};

/** Vanaf de bestelpagina: een geschil openen met je eigen verhaal erbij. */
router.post('/bestellingen/:id/geschil', (req, res) => {
  const orderId = Number(req.params.id);
  try {
    const id = openNewDispute(req.user, orderId, req.body);
    flash(res, `Printllocal kijkt mee. De andere kant heeft ${STATEMENT_HOURS} uur om zijn verhaal te doen.`);
    res.redirect(303, `/geschillen/${id}`);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    flash(res, err.message, 'error');
    res.redirect(303, `/bestellingen/${orderId}`);
  }
});

function statementCard(title, text, submittedAt, photos, mine) {
  return html`<article class="card statement${mine ? ' is-mine' : ''}">
    <div class="row-between"><strong>${title}</strong>${submittedAt ? html`<span class="muted small">${when(submittedAt)}</span>` : html`<span class="badge badge-muted">Nog niet ingediend</span>`}</div>
    ${text ? html`<p class="prose">${text}</p>` : ''}
    ${photoStrip(photos)}
  </article>`;
}

function disputePage(req, res, id, error = '', next) {
  const d = getDisputeFor(req.user, id);
  if (!d) return next();
  const order = getOrderFor({ id: d.customer_id }, d.order_id);
  const photos = attachmentsOf({ orderId: d.order_id }, 'problem');
  const of = (userId) => photos.filter((p) => p.user_id === userId);
  const mineKey = d.role === 'admin' ? null : d.role;
  const myDone = mineKey && d[`${mineKey}_submitted_at`];
  const messages = disputeMessages(d.id);

  const statementForm = mineKey && !myDone && d.status === 'open'
    ? html`<section class="card proposal">
        <h2>Jouw kant van het verhaal</h2>
        <p class="hint">Je ziet het verhaal van de ander pas als jij het jouwe hebt gedaan, of na de termijn. Termijn: tot ${when(d.deadline)}.</p>
        ${errorBox(error)}
        <form method="post" action="/geschillen/${d.id}/verhaal" class="form">
          <label>Wat is er volgens jou gebeurd, en wat wil je dat er gebeurt?
            <textarea name="verhaal" rows="5" maxlength="2000" required minlength="20"></textarea></label>
          ${photoPicker('Foto\'s', 'Bijvoorbeeld van de print naast een liniaal.')}
          <button class="btn btn-primary btn-block">Verhaal indienen</button>
        </form>
      </section>`
    : '';

  const statements = d.revealed
    ? html`<section class="stack">
        <h2>De twee verhalen</h2>
        ${statementCard(`Klant: ${d.customer_name}`, d.customer_statement, d.customer_submitted_at, of(d.customer_id), d.role === 'customer')}
        ${statementCard(`Aanbieder: ${d.provider_name}`, d.provider_statement, d.provider_submitted_at, of(d.provider_user_id), d.role === 'provider')}
      </section>`
    : myDone
      ? html`<div class="notice notice-warn">Je verhaal is binnen. Het verhaal van de ander zie je zodra dat er is, of uiterlijk ${when(d.deadline)}.</div>`
      : '';

  const decided = d.status === 'resolved'
    ? html`<section class="card next-step"><h2>Beslissing</h2><p><strong>${DECISIONS[d.decision]}${d.decision === 'partial' ? ` · ${money(d.refund_cents)}` : ''}</strong></p><p>${d.decision_note}</p><p class="muted small">${dateShort(d.decided_at)}</p></section>`
    : '';

  const chat = html`<section>
    <h2>Gesprek met Printllocal</h2>
    <ol class="dispute-log">${messages.map((m) => html`<li class="${m.user_id ? (m.is_admin ? 'from-admin' : m.user_id === req.user.id ? 'from-me' : 'from-other') : 'from-system'}">
      ${m.user_id ? html`<strong>${m.is_admin ? 'Printllocal' : m.author}</strong>` : ''}<span>${m.body}</span><time>${when(m.created_at)}</time></li>`)}</ol>
    ${d.status === 'open'
      ? d.revealed
        ? html`<form method="post" action="/geschillen/${d.id}/bericht" class="chat-inline"><textarea name="bericht" rows="2" maxlength="2000" required placeholder="${d.role === 'admin' ? 'Stel een vraag aan beide kanten' : 'Reageer of vul aan'}"></textarea><button class="btn btn-primary">Stuur</button></form>`
        : html`<p class="muted small">Het gesprek opent zodra beide verhalen er zijn.</p>`
      : ''}
  </section>`;

  const decisionForm = d.role === 'admin' && d.status === 'open'
    ? html`<section class="card">
        <h2>Beslissen</h2>
        ${errorBox(error)}
        <form method="post" action="/geschillen/${d.id}/beslissing" class="form">
          <div class="pills pills-1">${Object.entries(DECISIONS).map(([key, label]) => html`<label class="pill"><input type="radio" name="beslissing" value="${key}" required><span><strong>${label}</strong></span></label>`)}</div>
          <dl class="price">
            <div><dt>Print</dt><dd>${money(order.total_cents - order.shipping_cents)}</dd></div>
            ${order.shipping_cents ? html`<div><dt>Verzending (label al gebruikt)</dt><dd>${money(order.shipping_cents)}</dd></div>` : ''}
            <div class="price-total"><dt>Betaald door ${order.customer_name}</dt><dd>${money(order.total_cents)}</dd></div>
            <div><dt>${order.provider_name} krijgt nu</dt><dd>${money(order.payout_cents)}</dd></div>
          </dl>
          <p class="hint">Deel terug gaat van de printprijs af (max. ${money(order.total_cents - order.shipping_cents - 1)}); de commissie geldt dan alleen over wat de printer overhoudt. "Geld terug" stort alles terug, ook de verzending.</p>
          <label>Bedrag terug bij "deel terug" (€)<input name="bedrag" inputmode="decimal" placeholder="Bijv. ${((order.total_cents - order.shipping_cents) / 200).toFixed(2).replace('.', ',')} (de helft)"></label>
          <label>Toelichting voor beide kanten<textarea name="toelichting" rows="3" maxlength="1000" required minlength="10"></textarea></label>
          <button class="btn btn-primary btn-block" data-confirm="Deze beslissing is definitief. Doorgaan?">Beslissing nemen</button>
        </form>
      </section>`
    : '';

  const body = html`
    ${pageHead(`Geschil · bestelling #${d.order_id}`, { back: d.role === 'admin' ? '/beheer' : `/bestellingen/${d.order_id}`, sub: d.status === 'open' ? 'Printllocal beslist' : 'Afgerond' })}
    <section class="card offer-head">
      ${avatar(order.filename)}
      <div class="offer-who"><strong>${order.filename}</strong><div class="meta">${order.customer_name} → ${order.provider_name} · ${money(order.total_cents)} · ${order.delivery === 'pickup' ? 'ophalen' : 'verzenden'}</div></div>
      <a class="btn btn-small" href="/bestellingen/${d.order_id}">Bestelling</a>
    </section>
    ${photoStrip([...attachmentsOf({ orderId: d.order_id }, 'delivery'), ...attachmentsOf({ orderId: d.order_id }, 'problem')])}
    ${decided}
    ${statementForm}
    ${statements}
    ${decisionForm}
    ${chat}`;
  res.send(layout(req, { title: 'Geschil', body, active: d.role === 'admin' ? 'account' : 'orders' }));
}

router.get('/geschillen/:id', (req, res, next) => disputePage(req, res, Number(req.params.id), '', next));
router.post('/geschillen/:id/verhaal', action((req, id) => submitStatement(req.user, id, req.body), disputePage));
router.post('/geschillen/:id/bericht', action((req, id) => postDisputeMessage(req.user, id, req.body.bericht), disputePage));
router.post('/geschillen/:id/beslissing', requireAdmin, action((req, id) => {
  decideDispute(req.user, id, req.body);
  flash(req.res, 'Beslissing genomen. Beide kanten zijn op de hoogte.');
}, disputePage));

// ---------------------------------------------------------------- beheer

router.get('/beheer', (req, res) => {
  const disputes = disputesForAdmin();
  const open = disputes.filter((d) => d.status === 'open');
  const cal = calibrationReport();
  const body = html`
    ${pageHead('Beheer')}
    <section>
      <h2>Geschillen${open.length ? ` (${open.length} open)` : ''}</h2>
      ${disputes.length
        ? html`<div class="stack">${disputes.map((d) => html`<a class="card order-card" href="/geschillen/${d.id}">
            <div class="row-between"><strong>Bestelling #${d.order_id}</strong><span class="badge badge-${d.status === 'open' ? 'warn' : 'ok'}">${d.status === 'open' ? (d.customer_submitted_at && d.provider_submitted_at) || d.deadline_passed ? 'Klaar om te beslissen' : 'Wacht op verhalen' : DECISIONS[d.decision]}</span></div>
            <div class="meta">${d.customer_name} → ${d.provider_name} · ${money(d.total_cents)} · ${dateShort(d.created_at)}</div>
          </a>`)}</div>`
        : emptyState('Geen geschillen.')}
    </section>
    <section>
      <h2>Prijsmodel</h2>
      <p class="hint">Hoe ver de schatting van gewicht en printtijd afwijkt van wat aanbieders in hun slicer zien. Het model corrigeert zichzelf met deze factoren; hoe meer metingen, hoe zwaarder ze tellen.</p>
      ${cal.length
        ? html`<div class="card list-card"><table class="cal">
            <thead><tr><th>Groep</th><th>Metingen</th><th>Gewicht ×</th><th>Tijd ×</th></tr></thead>
            <tbody>${cal.map((c) => html`<tr><td>${c.label}</td><td>${c.n}</td><td>${c.weight.toFixed(2)}</td><td>${c.time.toFixed(2)}</td></tr>`)}</tbody>
          </table></div>`
        : html`<p class="muted">Nog geen metingen.</p>`}
    </section>`;
  res.send(layout(req, { title: 'Beheer', body, active: 'account' }));
});
