import { initDb } from './database.js';
import { autoValidation } from './services/escrow.js';
import app from './app.js';

const PORT = process.env.PORT || 3001;

await initDb();

app.listen(PORT, () => {
  if (!process.env.JWT_SECRET) {
    console.warn('  ⚠️  JWT_SECRET non défini : le secret de développement est utilisé.');
  }
  console.log(`\n  Job du Jour — serveur API sur http://localhost:${PORT}\n`);
});

// --- Validation automatique des tâches (libération des fonds après délai) ---
const runAutoValidation = async () => {
  try {
    const { liberees } = await autoValidation();
    if (liberees > 0) console.log(`  [auto-validation] ${liberees} tâche(s) libérée(s) automatiquement.`);
  } catch (err) {
    console.error('  [auto-validation] erreur :', err.message);
  }
};
runAutoValidation();
setInterval(runAutoValidation, 15 * 60 * 1000).unref();
