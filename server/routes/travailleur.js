import { Router } from 'express';
import db from '../database.js';
import { auth, requireRole } from '../middleware.js';

const router = Router();
router.use(auth, requireRole('travailleur'));

// GET /api/travailleur/profil
router.get('/profil', async (req, res) => {
  const u = await db
    .prepare('SELECT id, nom, prenom, telephone, ville, quartier, photo, bio, disponibilite, latitude, longitude, is_verified, verified_at FROM utilisateurs WHERE id = ?')
    .get(req.user.id);
  const competences = await db
    .prepare(
      `SELECT co.id, co.nom FROM competences co
       JOIN travailleur_competences tc ON tc.competence_id = co.id
       WHERE tc.travailleur_id = ?`
    )
    .all(req.user.id);
  const note = await db
    .prepare('SELECT AVG(note) AS moy, COUNT(*) AS nb FROM avis WHERE travailleur_id = ?')
    .get(req.user.id);
  res.json({
    ...u,
    competences,
    note_moyenne: note.moy ? Math.round(note.moy * 10) / 10 : 0,
    nb_avis: note.nb,
  });
});

// PUT /api/travailleur/profil
router.put('/profil', async (req, res) => {
  const { competences, disponibilite, photo, bio } = req.body;

  if (typeof bio !== 'undefined') {
    const value = typeof bio === 'string' ? bio.trim().slice(0, 500) : null;
    await db.prepare('UPDATE utilisateurs SET bio = ? WHERE id = ?').run(value || null, req.user.id);
  }
  if (typeof disponibilite !== 'undefined') {
    await db.prepare('UPDATE utilisateurs SET disponibilite = ? WHERE id = ?').run(disponibilite ? 1 : 0, req.user.id);
  }
  if (typeof photo !== 'undefined') {
    const value = typeof photo === 'string' ? photo.trim().slice(0, 500) : null;
    await db.prepare('UPDATE utilisateurs SET photo = ? WHERE id = ?').run(value || null, req.user.id);
  }
  if (Array.isArray(competences)) {
    await db.prepare('DELETE FROM travailleur_competences WHERE travailleur_id = ?').run(req.user.id);
    const findComp = db.prepare('SELECT id FROM competences WHERE nom = ?');
    const link = db.prepare('INSERT OR IGNORE INTO travailleur_competences (travailleur_id, competence_id) VALUES (?, ?)');
    for (const nom of competences.filter((c) => typeof c === 'string').slice(0, 50)) {
      const c = await findComp.get(nom.slice(0, 60));
      if (c) await link.run(req.user.id, c.id);
    }
  }
  res.json({ message: 'Profil mis à jour' });
});

export default router;