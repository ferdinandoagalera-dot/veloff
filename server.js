import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '0.0.0.0';

const app = await createApp({
  rootDir: ROOT,
  dbPath: process.env.DB_PATH || path.join(ROOT, 'data', 'veloff.sqlite'),
});

const { port } = await app.listen(PORT, HOST);
console.log(`VELOFF em http://localhost:${port}`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
