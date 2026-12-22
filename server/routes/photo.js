import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../database.js';
import { auth, requireRole } from '../middleware.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const router = Router();
router.use(auth, requireRole('client', 'travailleur'));

const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 400 * 1024; // ~400 Ko après redimensionnement côté client

// POST /api/photo — { image: "data:image/...;base64,..." } → sauvegarde + photo=URL
router.post('/', async (req, res) => {
  const image = req.body?.image;
  const m = typeof image === 'string' && image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
  if (!m) return res.status(400).json({ error: 'Image invalide (JPEG, PNG ou WebP requis).' });
  const [, mime, b64] = m;
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length || buf.length > MAX_BYTES) {
    return res.status(400).json({ error: 'Image trop lourde (max ~400 Ko).' });
  }
  // Vérification minimale du contenu (magic bytes).
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  const isWebp = buf.slice(8, 12).toString() === 'WEBP';
  if ((mime === 'image/jpeg' && !isJpeg) || (mime === 'image/png' && !isPng) || (mime === 'image/webp' && !isWebp)) {
    return res.status(400).json({ error: 'Le fichier ne correspond pas à une image valide.' });
  }

  // Une seule photo par utilisateur : on supprime l'ancienne (fichier legacy
  // /uploads uniquement — les nouvelles photos sont stockées en data URL en base).
  const old = (await db.prepare('SELECT photo FROM utilisateurs WHERE id = ?').get(req.user.id))?.photo;
  if (old?.startsWith('/uploads/')) {
    try { fs.unlinkSync(path.join(UPLOADS, path.basename(old))); } catch { /* ignore */ }
  }

  // Stockage serverless-compatible : la data URL est conservée en base
  // (pas de disque persistant sur Vercel). ~533 Ko max en base64.
  await db.prepare('UPDATE utilisateurs SET photo = ? WHERE id = ?').run(image, req.user.id);
  res.json({ photo: image });
});

export default router;
