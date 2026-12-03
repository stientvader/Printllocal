import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { loadUser, sameOriginOnly } from './services/auth.js';
import { loadFlash } from './flash.js';
import { html } from './html.js';
import { layout } from './views.js';
import { router as site } from './routes/site.js';
import { router as auth } from './routes/auth.js';
import { router as print } from './routes/print.js';
import { router as orders } from './routes/orders.js';
import { router as messages } from './routes/messages.js';
import { router as provider } from './routes/provider.js';
import { router as requests } from './routes/requests.js';
import { router as disputes } from './routes/disputes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Zet TRUST_PROXY=1 als de app achter een reverse proxy draait (voor het juiste IP-adres).
  if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      // Geen inline scripts: alle JavaScript komt uit eigen bestanden.
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      // Modellinks bevatten een geheim token; stuur ze nooit mee naar andere sites.
      'Referrer-Policy': 'same-origin',
    });
    next();
  });

  app.use(express.static(path.join(config.root, 'public')));
  app.use('/shared', express.static(path.join(config.root, 'shared')));

  app.use(sameOriginOnly);
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use((req, res, next) => {
    req.body ??= {};
    next();
  });
  app.use(loadUser, loadFlash);

  app.use(site, auth, print, orders, messages, provider, requests, disputes);
  // De configurator is (voorlopig) vervangen door de ideeënbox.
  app.get('/maken', (req, res) => res.redirect(301, '/aanvraag'));

  const wantsJson = (req) => req.path.startsWith('/api/');

  app.use((req, res) => {
    if (wantsJson(req)) return res.status(404).json({ error: 'Niet gevonden.' });
    const body = html`<div class="empty"><h1>Pagina niet gevonden</h1><p>Deze pagina bestaat niet, of je hebt er geen toegang toe.</p><a class="btn btn-primary" href="/">Naar de startpagina</a></div>`;
    res.status(404).send(layout(req, { title: 'Niet gevonden', body }));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const tooLarge = err.type === 'entity.too.large';
    const status = tooLarge ? 413 : err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    const message = tooLarge
      ? `Dit bestand is te groot (max. ${config.maxUploadBytes / 1024 / 1024} MB).`
      : status === 500 ? 'Er ging iets mis. Probeer het opnieuw.' : 'Ongeldig verzoek.';
    if (wantsJson(req)) return res.status(status).json({ error: message });
    const body = html`<div class="empty"><h1>Dat ging niet goed</h1><p>${message}</p><a class="btn btn-primary" href="/">Naar de startpagina</a></div>`;
    req.user ??= null;
    req.flash ??= null;
    res.status(status).send(layout(req, { title: 'Fout', body }));
  });

  return app;
}
