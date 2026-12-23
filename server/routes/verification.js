import { Router } from 'express';
import db from '../database.js';
import { auth, requireRole } from '../middleware.js';
import { cleanStr } from '../utils.js';
import { audit } from '../services/audit.js';

const router = Router();
router.use(auth);

// GET /api/verification — statut de vérification du compte connecté.
router.get('/', async (req, res) => {
  const u = await db
    .prepare('SELECT is_verified, verified_at, justificatif FROM utilisateurs WHERE id = ?')
    .get(req.user.id);
  res.json({
    is_verified: Boolean(u?.is_verified),
    verified_at: u?.verified_at || null,
    en_attente: Boolean(u?.justificatif && !u?.is_verified),
  });
});

// POST /api/verification/demande — soumettre un justificatif (photo/data URL).
// Le justificatif est conservé jusqu'à validation ou rejet admin.
router.post('/demande', async (req, res) => {
  const justificatif = typeof req.body?.justificatif === 'string' ? req.body.justificatif : '';
  if (!justificatif.startsWith('data:image/') || justificatif.length > 3_000_000) {
    return res.status(400).json({ error: 'Justificatif invalide (image requise, 3 Mo max).' });
  }
  const u = await db.prepare('SELECT is_verified, justificatif FROM utilisateurs WHERE id = ?').get(req.user.id);
  if (u?.is_verified) {
    return res.status(400).json({ error: 'Ce compte est déjà vérifié.' });
  }
  if (u?.justificatif) {
    return res.status(409).json({ error: 'Une demande de vérification est déjà en cours.' });
  }
  await db
    .prepare('UPDATE utilisateurs SET justificatif = ? WHERE id = ?')
    .run(justificatif, req.user.id);
  res.json({ ok: true, message: 'Demande envoyée. L’équipe l’examine sous 48 h.' });
});

// ─── Côté admin ──────────────────────────────────────────────────────────────

const adminRouter = Router();
adminRouter.use(auth, requireRole('admin'));

// GET /api/admin/verifications — demandes en attente.
adminRouter.get('/', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT id, nom, prenom, telephone, ville, quartier, role, justificatif
       FROM utilisateurs WHERE justificatif IS NOT NULL AND is_verified = 0
       ORDER BY id DESC`
    )
    .all();
  res.json({ demandes: rows.results });
});

// POST /api/admin/verifications/:id/valider
adminRouter.post('/:id/valider', async (req, res) => {
  const id = Number(req.params.id);
  const info = await db
    .prepare(
      `UPDATE utilisateurs SET is_verified = 1, verified_at = datetime('now')
       WHERE id = ? AND justificatif IS NOT NULL AND is_verified = 0`
    )
    .run(id);
  if (!info.changes) return res.status(404).json({ error: 'Demande introuvable ou déjà traitée' });
  await audit(req.user.id, 'verification_valider', `user:${id}`);
  res.json({ ok: true });
});

// POST /api/admin/verifications/:id/rejeter — efface le justificatif.
adminRouter.post('/:id/rejeter', async (req, res) => {
  const id = Number(req.params.id);
  const info = await db
    .prepare('UPDATE utilisateurs SET justificatif = NULL WHERE id = ? AND is_verified = 0')
    .run(id);
  if (!info.changes) return res.status(404).json({ error: 'Demande introuvable' });
  await audit(req.user.id, 'verification_rejeter', `user:${id}`);
  res.json({ ok: true });
});

export { adminRouter };
export default router;
