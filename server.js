import { config } from './src/config.js';
import { createApp } from './src/app.js';
import { seed } from './src/seed.js';

if (config.demo && (await seed())) console.log('Voorbeelddata aangemaakt (demo-modus).');

createApp().listen(config.port, () => {
  console.log(`${config.siteName} draait op http://localhost:${config.port}`);
});
