import { Router } from 'express';
import db from '../database.js';
import { schemas, valider } from '../validation.js';
import { auth, requireRole } from '../middleware.js';

const router = Router();

// GET /api/avis?travailleur_id= — derniers avis reçus par un travailleur
// (connecté requis : utilisé dans le dashboard client et le profil travailleur).
router.get('/', auth, async (req, res) => {
  const travailleurId = Number(req.query.travailleur_id);
  if (!Number.isInteger(travailleurId) || travailleurId <= 0) {
    return res.status(400).json({ error: 'travailleur_id invalide' });
  }
  const rows = await db
    .prepare(
      `SELECT a.id, a.note, a.commentaire, a.date_avis, a.tache_id,
              u.prenom AS client_prenom, u.nom AS client_nom
       FROM avis a
       JOIN utilisateurs u ON u.id = a.client_id
       WHERE a.travailleur_id = ?
       ORDER BY a.id DESC LIMIT 20`
    )
    .all(travailleurId);
  res.json(rows);
});

// POST /api/avis — noter un travailleur après une tâche terminée (client)
router.post('/', auth, requireRole('client'), async (req, res) => {
  const v = valider(schemas.avis, req, res);
  if (!v) return;
  const { tache_id, commentaire } = v;
  const n = v.note;
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    return res.status(400).json({ error: 'La note doit être un entier entre 1 et 5' });
  }
  if (commentaire && typeof commentaire !== 'string') {
    return res.status(400).json({ error: 'Commentaire invalide' });
  }

  const tache = await db
    .prepare('SELECT * FROM taches WHERE id = ? AND client_id = ?')
    .get(tache_id, req.user.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  if (tache.statut !== 'terminee') {
    return res.status(400).json({ error: 'La tâche doit être terminée pour laisser un avis' });
  }

  const cand = await db
    .prepare("SELECT travailleur_id FROM candidatures WHERE tache_id = ? AND statut = 'acceptee'")
    .get(tache_id);
  if (!cand) return res.status(400).json({ error: 'Aucun travailleur accepté pour cette tâche' });

  const exists = await db
    .prepare('SELECT id FROM avis WHERE tache_id = ? AND client_id = ?')
    .get(tache_id, req.user.id);
  if (exists) return res.status(409).json({ error: 'Vous avez déjà noté cette tâche' });

  await db.prepare(
    'INSERT INTO avis (tache_id, client_id, travailleur_id, note, commentaire) VALUES (?, ?, ?, ?, ?)'
  ).run(tache_id, req.user.id, cand.travailleur_id, n, String(commentaire || '').slice(0, 1000));
  // Miroir dans la table reviews (système bidirectionnel) — best effort :
  // ne fait pas échouer l'avis si la contrainte UNIQUE est déjà remplie.
  try {
    await db.prepare(
      'INSERT INTO reviews (task_id, reviewer_id, reviewee_id, rating, comment) VALUES (?, ?, ?, ?, ?)'
    ).run(tache_id, req.user.id, cand.travailleur_id, n, String(commentaire || '').slice(0, 500));
  } catch { /* avis déjà présent dans reviews */ }
  res.status(201).json({ message: 'Avis enregistré, merci !' });
});

export default router;