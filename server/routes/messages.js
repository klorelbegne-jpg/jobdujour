import { Router } from 'express';
import db from '../database.js';
import { auth } from '../middleware.js';

const router = Router();
router.use(auth);

// Conversation privée entre le client et le travailleur retenu d'une tâche.
// Accessible uniquement aux deux parties (admin exclu volontairement :
// la modération passe par les litiges).
async function contexte(tacheId, userId) {
  const tache = await db
    .prepare('SELECT id, client_id, travailleur_id, statut, titre FROM taches WHERE id = ?')
    .get(tacheId);
  if (!tache) return { erreur: [404, 'Tâche introuvable'] };
  const estClient = tache.client_id === userId;
  const estTravailleur = tache.travailleur_id === userId;
  if (!estClient && !estTravailleur) {
    return { erreur: [403, 'Conversation réservée aux parties de cette tâche'] };
  }
  if (!tache.travailleur_id) {
    return { erreur: [409, "La discussion s'ouvre quand un travailleur est retenu"] };
  }
  return { tache, estClient, estTravailleur };
}

const MESSAGE_SELECT = `
  SELECT m.id, m.tache_id, m.expediteur_id, m.contenu, m.date_creation,
         u.nom AS expediteur_nom, u.prenom AS expediteur_prenom, u.photo AS expediteur_photo
  FROM messages m
  JOIN utilisateurs u ON u.id = m.expediteur_id
`;

// GET /api/taches/:id/messages — historique (200 derniers, chronologique)
router.get('/:id/messages', async (req, res) => {
  const { erreur } = await contexte(req.params.id, req.user.id);
  if (erreur) return res.status(erreur[0]).json({ error: erreur[1] });
  const rows = (
    await db
      .prepare(`${MESSAGE_SELECT} WHERE m.tache_id = ? ORDER BY m.id DESC LIMIT 200`)
      .all(req.params.id)
  ).reverse();
  res.json(
    rows.map((m) => ({ ...m, moi: m.expediteur_id === req.user.id }))
  );
});

// POST /api/taches/:id/messages — envoyer un message
router.post('/:id/messages', async (req, res) => {
  const { erreur } = await contexte(req.params.id, req.user.id);
  if (erreur) return res.status(erreur[0]).json({ error: erreur[1] });

  const contenu = typeof req.body?.contenu === 'string' ? req.body.contenu.trim() : '';
  if (!contenu || contenu.length > 1000) {
    return res.status(400).json({ error: 'Message vide ou trop long (1000 caractères max).' });
  }

  const info = await db
    .prepare('INSERT INTO messages (tache_id, expediteur_id, contenu) VALUES (?, ?, ?)')
    .run(req.params.id, req.user.id, contenu);

  const msg = await db
    .prepare(`${MESSAGE_SELECT} WHERE m.id = ?`)
    .get(info.lastInsertRowid);
  res.status(201).json({ ...msg, moi: true });
});

export default router;
