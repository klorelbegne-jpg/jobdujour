import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import db from '../database.js';
import { auth, requireRole } from '../middleware.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const router = Router();
router.use(auth);

const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 400 * 1024;
const MAX_PREUVES = 3; // photos max par envoi

// Qui peut voir les preuves d'une tâche : client propriétaire, travailleur
// retenu, ou admin (pour trancher les litiges).
function peutVoir(tache, user) {
  return (
    user.role === 'admin' ||
    tache.client_id === user.id ||
    tache.travailleur_id === user.id
  );
}

const qPreuves = db.prepare(
  `SELECT p.id, p.tache_id, p.photo, p.commentaire, p.date_creation,
          u.nom AS auteur_nom, u.prenom AS auteur_prenom
   FROM preuves p JOIN utilisateurs u ON u.id = p.utilisateur_id
   WHERE p.tache_id = ? ORDER BY p.id ASC`
);

// GET /api/taches/:id/preuves — photos de preuve déposées par le travailleur
router.get('/:id/preuves', (req, res) => {
  const tache = db.prepare('SELECT * FROM taches WHERE id = ?').get(req.params.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  if (!peutVoir(tache, req.user)) {
    return res.status(403).json({ error: 'Non autorisé' });
  }
  res.json(qPreuves.all(tache.id));
});

// POST /api/taches/:id/preuves — le travailleur retenu dépose des photos de fin.
// { photos: ["data:image/...;base64,..."], commentaire? } — max 3 par envoi.
router.post('/:id/preuves', requireRole('travailleur'), (req, res) => {
  const tache = db.prepare('SELECT * FROM taches WHERE id = ?').get(req.params.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  if (tache.travailleur_id !== req.user.id) {
    return res.status(403).json({ error: "Vous n'êtes pas le travailleur retenu." });
  }
  if (tache.statut !== 'en_cours' || tache.statut_paiement !== 'bloque') {
    return res.status(409).json({ error: 'Les preuves ne peuvent être ajoutées qu’en cours de mission.' });
  }

  const photos = Array.isArray(req.body?.photos) ? req.body.photos : [];
  const commentaire =
    typeof req.body?.commentaire === 'string' ? req.body.commentaire.trim().slice(0, 300) : '';
  if (!photos.length || photos.length > MAX_PREUVES) {
    return res.status(400).json({ error: `Entre 1 et ${MAX_PREUVES} photos requises.` });
  }

  const existantes = db
    .prepare('SELECT COUNT(*) AS n FROM preuves WHERE tache_id = ?')
    .get(tache.id).n;
  if (existantes + photos.length > 6) {
    return res.status(400).json({ error: 'Maximum 6 photos de preuve par tâche.' });
  }

  const insert = db.prepare(
    'INSERT INTO preuves (tache_id, utilisateur_id, photo, commentaire) VALUES (?, ?, ?, ?)'
  );
  const creees = [];
  for (const image of photos) {
    const m = typeof image === 'string' && image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
    if (!m) return res.status(400).json({ error: 'Image invalide (JPEG, PNG ou WebP requis).' });
    const [, mime, b64] = m;
    const buf = Buffer.from(b64, 'base64');
    if (!buf.length || buf.length > MAX_BYTES) {
      return res.status(400).json({ error: 'Image trop lourde (max ~400 Ko).' });
    }
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isWebp = buf.slice(8, 12).toString() === 'WEBP';
    if ((mime === 'image/jpeg' && !isJpeg) || (mime === 'image/png' && !isPng) || (mime === 'image/webp' && !isWebp)) {
      return res.status(400).json({ error: 'Le fichier ne correspond pas à une image valide.' });
    }
    const name = `p${tache.id}-${req.user.id}-${crypto.randomBytes(6).toString('hex')}.${MIME_EXT[mime]}`;
    fs.writeFileSync(path.join(UPLOADS, name), buf);
    const info = insert.run(tache.id, req.user.id, `/uploads/${name}`, commentaire);
    creees.push({ id: Number(info.lastInsertRowid), photo: `/uploads/${name}` });
  }
  res.status(201).json({ message: 'Preuve(s) enregistrée(s)', preuves: creees });
});

// DELETE /api/taches/:id/preuves/:preuveId — retirer une preuve (avant validation)
router.delete('/:id/preuves/:preuveId', requireRole('travailleur'), (req, res) => {
  const p = db
    .prepare('SELECT * FROM preuves WHERE id = ? AND tache_id = ?')
    .get(req.params.preuveId, req.params.id);
  if (!p) return res.status(404).json({ error: 'Preuve introuvable' });
  if (p.utilisateur_id !== req.user.id) return res.status(403).json({ error: 'Non autorisé' });
  const tache = db.prepare('SELECT statut, statut_paiement FROM taches WHERE id = ?').get(req.params.id);
  if (tache.statut !== 'en_cours' || tache.statut_paiement !== 'bloque') {
    return res.status(409).json({ error: 'Preuves verrouillées une fois la fin déclarée.' });
  }
  db.prepare('DELETE FROM preuves WHERE id = ?').run(p.id);
  if (p.photo?.startsWith('/uploads/')) {
    try { fs.unlinkSync(path.join(UPLOADS, path.basename(p.photo))); } catch { /* ignore */ }
  }
  res.json({ message: 'Preuve supprimée' });
});

export default router;
