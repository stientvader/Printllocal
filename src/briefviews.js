import { html, raw } from './html.js';
import { checked } from './views.js';
import { LOADS, FINISHES, briefRows, readBrief } from './services/briefs.js';
import { PURPOSES } from '../shared/estimate.js';

// Bouwstenen voor de "opdracht": invullen (klant) en teruglezen (klant en aanbieder).

const choice = (name, value, label, isChecked) => html`
  <label class="pill pill-plain"><input type="radio" name="${name}" value="${value}"${checked(isChecked)}><span><strong>${label}</strong></span></label>`;

/** Foto's kiezen; uploaden gebeurt meteen in de browser (zie app.js), het formulier stuurt alleen de sleutels mee. */
export function photoPicker(label = 'Foto\'s', hint = '') {
  return html`<div class="photos" data-photos>
    <span class="field-label">${label} <span class="muted">(optioneel)</span></span>
    <div class="photo-row" data-photo-list>
      <label class="photo-add"><input type="file" accept="image/jpeg,image/png,image/webp" multiple class="visually-hidden"><span aria-hidden="true">+</span><span class="visually-hidden">Foto toevoegen</span></label>
    </div>
    ${hint ? html`<span class="hint">${hint}</span>` : ''}
    <span class="hint" data-photo-error role="alert"></span>
  </div>`;
}

/** De optionele details: alles wat de aanbieder helpt, niets wat de klant moet weten over printen. */
export function detailFields(values = {}, { purpose = false } = {}) {
  return html`
    ${purpose
      ? html`<fieldset><legend>Waar is het voor?</legend>
          <div class="pills pills-odd">${Object.entries(PURPOSES).map(([key, p]) => html`
            <label class="pill"><input type="radio" name="doel" value="${key}"${checked(values.doel === key)}><span><strong>${p.label}</strong><small>${p.hint}</small></span></label>`)}</div>
        </fieldset>`
      : ''}
    <label>Moet het ergens op of in passen?
      <input name="past" value="${values.past ?? ''}" maxlength="200" placeholder="Bijv. op een as van 8 mm"></label>
    <fieldset><legend>Hoeveel kracht komt erop?</legend>
      <div class="pills pills-3">${Object.entries(LOADS).map(([key, label]) => choice('belasting', key, label, values.belasting === key))}</div>
    </fieldset>
    <fieldset><legend>Hoe moet het eruitzien?</legend>
      <div class="pills">${Object.entries(FINISHES).map(([key, label]) => choice('afwerking', key, label, values.afwerking === key))}</div>
    </fieldset>
    <label>Wanneer heb je het nodig?
      <input type="date" name="deadline" value="${values.deadline ?? ''}"></label>`;
}

export const photoStrip = (attachments) =>
  attachments.length
    ? html`<div class="photo-row">${attachments.map((a) => html`<a class="photo" href="/bijlagen/${a.token}"><img src="/bijlagen/${a.token}" alt="Foto" loading="lazy"></a>`)}</div>`
    : '';

/** De opdracht in vaste volgorde: waarvoor, waar op letten, wanneer, en de woorden en foto's van de klant. */
export function briefBlock({ purpose, brief, text, photos = [] }) {
  const rows = [
    PURPOSES[purpose] ? ['Waarvoor', PURPOSES[purpose].label] : null,
    ...briefRows(typeof brief === 'string' ? readBrief(brief) : brief),
  ].filter(Boolean);
  if (!rows.length && !text && !photos.length) return '';
  return html`
    ${text ? html`<p class="prose brief-text">${text}</p>` : ''}
    ${photoStrip(photos)}
    ${rows.length ? html`<dl class="spec">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : ''}`;
}

export const open = (cond) => (cond ? raw(' open') : '');
