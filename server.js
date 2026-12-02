import { config } from './src/config.js';
import { createApp } from './src/app.js';
import { seed } from './src/seed.js';
import { autoComplete } from './src/services/orders.js';

if (config.demo && (await seed())) console.log('Voorbeelddata aangemaakt (demo-modus).');

// Bestellingen waar de klant niet op reageert, sluiten vanzelf (zie orders.autoComplete).
autoComplete();
setInterval(autoComplete, 60 * 60 * 1000).unref();

createApp().listen(config.port, () => {
  console.log(`${config.siteName} draait op http://localhost:${config.port}`);
});
