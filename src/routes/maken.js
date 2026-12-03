import { Router } from 'express';
import { html, json } from '../html.js';
import { layout, icon, pageHead, citySelect, checked } from '../views.js';
import { isCity } from '../cities.js';
import { TEMPLATES } from '../../shared/parts.js';
import { PURPOSES } from '../../shared/estimate.js';

// Configurator voor wie een idee heeft maar geen 3D-bestand: kies een onderdeel, vul de
// maten in, zie het meteen in 3D met een prijs. Het model wordt in de browser gemaakt en
// daarna als gewoon bestand besteld, zodat de rest van de bestelling hetzelfde loopt.

export const router = Router();

router.get('/maken', (req, res) => {
  const first = Object.hasOwn(TEMPLATES, String(req.query.sjabloon)) ? String(req.query.sjabloon) : 'knop';
  const city = isCity(String(req.query.plaats)) ? String(req.query.plaats) : req.user?.city || '';
  const cfg = {
    templates: Object.fromEntries(Object.entries(TEMPLATES).map(([key, t]) => [key, { purpose: t.purpose, label: t.label }])),
    purposes: PURPOSES,
  };

  const body = html`
    ${pageHead('Zelf maken', { sub: 'Kies een onderdeel en vul de maten in. Je ziet meteen hoe het eruitziet en wat het kost.' })}
    <noscript><div class="notice notice-warn">De configurator werkt alleen met JavaScript aan. <a class="link" href="/aanvraag">Beschrijf je idee</a> in plaats daarvan.</div></noscript>

    <form id="maker" class="options" autocomplete="off">
      <fieldset>
        <legend>Wat wil je maken?</legend>
        <div class="pills">${Object.entries(TEMPLATES).map(([key, t]) => html`
          <label class="pill"><input type="radio" name="sjabloon" value="${key}"${checked(key === first)}><span><strong>${t.label}</strong><small>${t.hint}</small></span></label>`)}</div>
      </fieldset>

      <section class="card model-card">
        <canvas id="viewer" aria-label="3D-voorbeeld van je onderdeel"></canvas>
        <p class="model-meta"><strong id="m-size">–</strong> <span class="muted" id="m-price"></span></p>
      </section>

      ${Object.entries(TEMPLATES).map(([key, t]) => html`
        <fieldset class="params" data-template="${key}"${key === first ? '' : html` hidden`}>
          <legend>Maten in millimeter</legend>
          ${Object.entries(t.params).map(([name, p]) => html`
            <label class="param">${p.label}
              <span class="param-row">
                <input type="range" min="${p.min}" max="${p.max}" step="${p.step ?? 1}" value="${p.value}" data-param="${name}" aria-hidden="true" tabindex="-1">
                <input type="number" min="${p.min}" max="${p.max}" step="${p.step ?? 1}" value="${p.value}" data-param="${name}" inputmode="decimal">
              </span>
              ${p.hint ? html`<span class="hint">${p.hint}</span>` : ''}
            </label>`)}
        </fieldset>`)}

      <label>Jouw plaats${citySelect('plaats', city, { required: false, placeholder: 'Kies een plaats voor afstanden' })}</label>
      <p class="notice notice-error" id="maker-error" role="alert" hidden></p>
      <button type="button" class="btn btn-accent btn-large btn-block" id="maker-order">${icon('cube')} Kies een aanbieder</button>
      <p class="muted small center">Je kiest hierna nog materiaal, kleur en wie het print.</p>
    </form>

    <a class="card choice-card" href="/aanvraag">
      <div><strong>Staat het er niet tussen?</strong><p class="meta">Beschrijf je idee met een foto. Aanbieders sturen je een prijs.</p></div>
      ${icon('arrow')}
    </a>
    <script type="application/json" id="maker-cfg">${json(cfg)}</script>`;
  res.send(layout(req, { title: 'Zelf maken', body, active: 'print', scripts: ['/js/maken.js'] }));
});

