import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  siteName: 'Printllocal',
  root,
  port: Number(process.env.PORT) || 3000,
  dataDir: process.env.DATA_DIR || path.join(root, 'data'),
  production: process.env.NODE_ENV === 'production',
  // Demo-modus: voorbeelddata bij de eerste start en demo-accounts op de inlogpagina.
  demo: process.env.DEMO !== '0',
  // Commissie die het platform inhoudt op de printprijs (niet op verzendkosten).
  platformFeePct: 10,
  maxUploadBytes: 50 * 1024 * 1024,
  // Beheerders (beslissen over geschillen): komma-gescheiden e-mailadressen.
  adminEmails: String(process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
};
