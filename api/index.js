// Entrée serverless Vercel : expose l'app Express sous /api/*.
// L'initialisation DB (schéma + seeds) est faite une fois par cold start.
import app from '../server/app.js';
import { initDb } from '../server/database.js';

let ready;
const ensureDb = () => {
  ready ??= initDb().catch((err) => {
    ready = undefined; // permet une nouvelle tentative au prochain appel
    throw err;
  });
  return ready;
};

export default async function handler(req, res) {
  await ensureDb();
  return app(req, res);
}
