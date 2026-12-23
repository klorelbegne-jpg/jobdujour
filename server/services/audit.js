import db from '../database.js';

// Journal d'audit : trace les actions admin (validation identité, litiges, suspensions…).
// Best effort — n'interrompt jamais l'action principale en cas d'échec.
export async function audit(adminId, action, cible = null, details = null) {
  try {
    await db
      .prepare('INSERT INTO audit_log (admin_id, action, cible, details) VALUES (?, ?, ?, ?)')
      .run(adminId, String(action).slice(0, 80), cible ? String(cible).slice(0, 200) : null, details ? String(details).slice(0, 500) : null);
  } catch (err) {
    console.error('  [audit] échec enregistrement :', err.message);
  }
}
