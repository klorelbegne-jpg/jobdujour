import { Router } from 'express';
import db, { tx } from '../database.js';
import { auth, requireRole } from '../middleware.js';
import { handleAsync } from '../http.js';
import * as escrow from '../services/escrow.js';
import { audit } from '../services/audit.js';

const router = Router();
router.use(auth, requireRole('admin'));

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  const clients = (await db.prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE role = 'client'").get()).n;
  const travailleurs = (await db.prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE role = 'travailleur'").get()).n;
  const taches = (await db.prepare('SELECT COUNT(*) AS n FROM taches').get()).n;
  const terminees = (await db.prepare("SELECT COUNT(*) AS n FROM taches WHERE statut = 'terminee'").get()).n;
  const fondsBloques = (
    await db
      .prepare("SELECT COALESCE(SUM(montant_bloque), 0) AS n FROM taches WHERE statut_paiement = 'bloque'")
      .get()
  ).n;
  const commissions = (
    await db
      .prepare("SELECT COALESCE(SUM(montant), 0) AS n FROM transactions WHERE type = 'commission'")
      .get()
  ).n;
  res.json({ clients, travailleurs, taches, terminees, fonds_bloques: fondsBloques, commissions });
});

// GET /api/admin/transactions — journal global paginé
router.get('/transactions', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
  const offset = (page - 1) * size;
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM transactions').get()).n;
  const lignes = await db
    .prepare(
      `SELECT tr.*, u.nom AS user_nom, u.prenom AS user_prenom, u.role AS user_role
       FROM transactions tr JOIN utilisateurs u ON u.id = tr.utilisateur_id
       ORDER BY tr.id DESC LIMIT ? OFFSET ?`
    )
    .all(size, offset);
  res.json({ total, page, pageSize: size, transactions: lignes });
});

// GET /api/admin/litiges — litiges non tranchés en premier
router.get('/litiges', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT l.*, t.titre, t.budget, t.montant_bloque, t.statut_paiement,
              uc.nom AS client_nom, uc.prenom AS client_prenom,
              ut.nom AS travailleur_nom, ut.prenom AS travailleur_prenom,
              ou.nom AS ouvert_nom, ou.prenom AS ouvert_prenom
       FROM litiges l
       JOIN taches t ON t.id = l.tache_id
       JOIN utilisateurs uc ON uc.id = t.client_id
       LEFT JOIN utilisateurs ut ON ut.id = t.travailleur_id
       JOIN utilisateurs ou ON ou.id = l.ouvert_par
       ORDER BY (l.statut = 'ouvert') DESC, l.id DESC`
    )
    .all();
  // Joint les photos de preuve déposées par le travailleur (aide à trancher).
  const qPreuves = db.prepare(
    `SELECT p.id, p.photo, p.commentaire, p.date_creation,
            u.nom AS auteur_nom, u.prenom AS auteur_prenom
     FROM preuves p JOIN utilisateurs u ON u.id = p.utilisateur_id
     WHERE p.tache_id = ? ORDER BY p.id ASC`
  );
  for (const l of rows) l.preuves = await qPreuves.all(l.tache_id);
  res.json(rows);
});

// POST /api/admin/litiges/:id/trancher — { decision: 'rembourser' | 'liberer' | 'partager' }
router.post('/litiges/:id/trancher', async (req, res) =>
  handleAsync(res, async () => {
    await escrow.trancherLitige({ litigeId: req.params.id, decision: req.body.decision, adminId: req.user.id });
    await audit(req.user.id, 'litige_trancher', `litige:${req.params.id}`, req.body.decision);
  })
);

// GET /api/admin/utilisateurs
router.get('/utilisateurs', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT id, nom, prenom, telephone, ville, quartier, role, photo, disponibilite, suspendu, solde
       FROM utilisateurs ORDER BY id DESC`
    )
    .all();
  res.json(rows);
});

// GET /api/admin/taches
router.get('/taches', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT t.*, u.nom AS client_nom, u.prenom AS client_prenom
       FROM taches t JOIN utilisateurs u ON u.id = t.client_id
       ORDER BY t.id DESC`
    )
    .all();
  res.json(rows);
});

// DELETE /api/admin/taches/:id
// Sécurité : une tâche avec des fonds bloqués ('bloque') est remboursée au client
// avant suppression ; une tâche en litige doit d'abord être tranchée.
router.delete('/taches/:id', async (req, res) => {
  const tache = await db.prepare('SELECT * FROM taches WHERE id = ?').get(req.params.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  if (tache.statut_paiement === 'litige') {
    return res.status(409).json({ error: 'Tâche en litige : tranchez le litige avant de supprimer.' });
  }
  if (tache.statut_paiement === 'bloque' && tache.montant_bloque > 0) {
    await tx(async () => {
      await db.prepare(
        "INSERT INTO transactions (utilisateur_id, tache_id, type, montant, reference) VALUES (?, ?, 'remboursement', ?, ?)"
      ).run(tache.client_id, tache.id, tache.montant_bloque, `ADMIN-SUPPR-${tache.id}`);
      await db.prepare('UPDATE utilisateurs SET solde = solde + ? WHERE id = ?').run(tache.montant_bloque, tache.client_id);
      await db.prepare('DELETE FROM taches WHERE id = ?').run(tache.id);
    });
  } else {
    await db.prepare('DELETE FROM taches WHERE id = ?').run(tache.id);
  }
  await audit(req.user.id, 'tache_supprimer', `tache:${tache.id}`, tache.titre);
  res.json({ message: 'Tâche supprimée' });
});

// PUT /api/admin/utilisateurs/:id/suspendre
router.put('/utilisateurs/:id/suspendre', async (req, res) => {
  const { suspendu } = req.body;
  const info = await db
    .prepare("UPDATE utilisateurs SET suspendu = ? WHERE id = ? AND role != 'admin'")
    .run(suspendu ? 1 : 0, req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Utilisateur introuvable ou protégé' });
  await audit(req.user.id, suspendu ? 'utilisateur_suspendre' : 'utilisateur_reactiver', `user:${req.params.id}`);
  res.json({ message: suspendu ? 'Utilisateur suspendu' : 'Utilisateur réactivé' });
});

export default router;