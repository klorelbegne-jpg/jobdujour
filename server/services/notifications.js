// Notifications in-app :_alertes temps réel léger (cloche navbar).
// Toujours insérées (gratuites) ; les notifications WhatsApp restent soumises
// à l'opt-in utilisateur (voir services/whatsapp.js).
import db from '../database.js';

// Insère une notification. Ne lève jamais : une alerte ne doit pas casser
// l'opération métier qui l'a déclenchée. Dans tx(), suit la transaction.
export async function notifier(utilisateurId, { type, titre, message = null, lien = null }) {
  try {
    await db
      .prepare(
        'INSERT INTO notifications (utilisateur_id, type, titre, message, lien) VALUES (?, ?, ?, ?, ?)'
      )
      .run(utilisateurId, type, String(titre).slice(0, 120), message ? String(message).slice(0, 300) : null, lien || null);
  } catch {
    /* ignore */
  }
}

// Notifie tous les travailleurs dont une compétence correspond à la catégorie
// de la tâche (même liste de noms : Ménage, Plomberie, …). Limité pour éviter
// le spam sur une grosse base.
export async function notifierTravailleurs(categorie, tacheId, { titre, message, lien }) {
  try {
    const rows = await db
      .prepare(
        `SELECT DISTINCT tc.travailleur_id AS id
         FROM travailleur_competences tc
         JOIN competences c ON c.id = tc.competence_id
         JOIN utilisateurs u ON u.id = tc.travailleur_id
         WHERE c.nom = ? AND u.role = 'travailleur' AND u.suspendu = 0
         LIMIT 100`
      )
      .all(categorie);
    for (const r of rows) {
      await notifier(r.id, { type: 'nouvelle_tache', titre, message, lien });
    }
  } catch {
    /* ignore */
  }
}

export default { notifier, notifierTravailleurs };
