import { Router } from 'express';
import db from '../database.js';
import { auth } from '../middleware.js';

const router = Router();
router.use(auth);

// GET /api/notifications — 50 dernières + nombre de non lues
router.get('/', async (req, res) => {
  const [items, count] = await Promise.all([
    db
      .prepare(
        `SELECT id, type, titre, message, lien, lue, date_creation
         FROM notifications WHERE utilisateur_id = ?
         ORDER BY id DESC LIMIT 50`
      )
      .all(req.user.id),
    db
      .prepare('SELECT COUNT(*) AS n FROM notifications WHERE utilisateur_id = ? AND lue = 0')
      .get(req.user.id),
  ]);
  res.json({ notifications: items, non_lues: count.n });
});

// POST /api/notifications/:id/lire — marquer une notification comme lue
router.post('/:id/lire', async (req, res) => {
  await db
    .prepare('UPDATE notifications SET lue = 1 WHERE id = ? AND utilisateur_id = ?')
    .run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// POST /api/notifications/lire-tout — tout marquer comme lu
router.post('/lire-tout', async (req, res) => {
  await db
    .prepare('UPDATE notifications SET lue = 1 WHERE utilisateur_id = ? AND lue = 0')
    .run(req.user.id);
  res.json({ ok: true });
});

export default router;
