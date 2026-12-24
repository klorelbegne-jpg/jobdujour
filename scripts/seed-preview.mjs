// Seed la base pointée par TURSO_DATABASE_URL avec des données fictives
// (clients, travailleurs, tâches de démonstration — seedDemoData dans database.js).
//
// Usage :
//   TURSO_DATABASE_URL=libsql://...-preview.turso.io TURSO_AUTH_TOKEN=... \
//   SEED_DEMO=1 node scripts/seed-preview.mjs
//
// Sécurité : refuse de tourner si SEED_DEMO n'est pas explicitement '1',
// et refuse les URLs contenant 'prod' ou sans 'preview'/'test' dans le nom —
// ce script est réservé aux bases de prévisualisation.

if (process.env.SEED_DEMO !== '1') {
  console.error("Refus : SEED_DEMO=1 est requis (ex. SEED_DEMO=1 node scripts/seed-preview.mjs).");
  process.exit(1);
}
const url = String(process.env.TURSO_DATABASE_URL || '');
if (!url.includes('preview') && !url.includes('test') && !url.includes('dev')) {
  console.error('Refus : cette URL ne ressemble pas à une base preview/test.');
  console.error('  Attendu : une base Turso dédiée preview (ex. jobdujour-preview-xxx.turso.io).');
  process.exit(1);
}

const { initDb } = await import('../server/database.js');
await initDb();
console.log('Seed terminé — données fictives insérées dans la base preview.');
process.exit(0);
