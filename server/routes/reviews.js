import { Router } from 'express';
import db from '../database.js';
import { auth } from '../middleware.js';
import { cleanStr } from '../utils.js';
import { notifier } from '../services/notifications.js';
import { schemas, valider } from '../validation.js';

const router = Router();

// POST /api/reviews — noter l'autre partie d'une mission terminée.
// Le reviewer doit être le client OU le travailleur de la tâche ; le reviewee
// est toujours l'autre partie. Une seule note par mission et par reviewer.
router.post('/', auth, async (req, res) => {
  const v = valider(schemas.review, req, res);
  if (!v) return;
  const tacheId = v.tache_id;
  const rating = v.rating;
  const comment = cleanStr(v.comment, 500) || '';
  if (!Number.isInteger(tacheId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Données invalides (note de 1 à 5 requise)' });
  }

  const tache = await db
    .prepare('SELECT id, statut, client_id, travailleur_id FROM taches WHERE id = ?')
    .get(tacheId);
  if (!tache || tache.statut !== 'terminee' || !tache.travailleur_id) {
    return res.status(400).json({ error: 'Avis possible uniquement après validation d’une mission.' });
  }

  const isClient = tache.client_id === req.user.id;
  const isWorker = tache.travailleur_id === req.user.id;
  if (!isClient && !isWorker) {
    return res.status(403).json({ error: 'Seuls les participants de la mission peuvent la noter.' });
  }
  const revieweeId = isClient ? tache.travailleur_id : tache.client_id;

  try {
    await db
      .prepare(
        `INSERT INTO reviews (task_id, reviewer_id, reviewee_id, rating, comment)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(tacheId, req.user.id, revieweeId, rating, comment);
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'Vous avez déjà noté cette mission.' });
    }
    throw err;
  }

  const auteur = await db
    .prepare('SELECT prenom, nom FROM utilisateurs WHERE id = ?')
    .get(req.user.id);
  const nomAuteur = auteur ? `${auteur.prenom} ${auteur.nom}`.trim() : 'Un utilisateur';
  await notifier(revieweeId, {
    type: 'avis',
    titre: `Nouvel avis — ${rating}/5`,
    message: `${nomAuteur} a laissé un avis sur votre mission « #${tacheId} » : « ${comment.slice(0, 80)}${comment.length > 80 ? '…' : ''} »`,
    lien: revieweeId === tache.travailleur_id ? '/travailleur/profil' : '/client/tableau-de-bord',
  });

  const agg = await db
    .prepare('SELECT AVG(rating) AS moy, COUNT(*) AS nb FROM reviews WHERE reviewee_id = ?')
    .get(revieweeId);
  res.status(201).json({
    ok: true,
    note_moyenne: Math.round((agg.moy || 0) * 10) / 10,
    nombre_avis: agg.nb,
  });
});

// GET /api/reviews?user_id= — note moyenne (1 décimale) + liste des avis reçus.
router.get('/', auth, async (req, res) => {
  const userId = Number(req.query.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'user_id requis' });
  }
  const [agg, liste] = await Promise.all([
    db.prepare('SELECT AVG(rating) AS moy, COUNT(*) AS nb FROM reviews WHERE reviewee_id = ?').get(userId),
    db
      .prepare(
        `SELECT r.id, r.rating, r.comment, r.created_at, r.task_id,
                u.prenom, u.nom, u.role
         FROM reviews r JOIN utilisateurs u ON u.id = r.reviewer_id
         WHERE r.reviewee_id = ? ORDER BY r.id DESC LIMIT 20`
      )
      .all(userId),
  ]);
  res.json({
    note_moyenne: Math.round((agg.moy || 0) * 10) / 10,
    nombre_avis: agg.nb,
    avis: liste.results,
  });
});

export default router;
