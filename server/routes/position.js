import { Router } from 'express';
import db from '../database.js';
import { auth, requireRole } from '../middleware.js';
import { positionValide } from '../geo.js';

const router = Router();
router.use(auth, requireRole('client', 'travailleur'));

// PUT /api/position — { latitude, longitude } (null pour effacer)
router.put('/', async (req, res) => {
  const { latitude, longitude } = req.body || {};
  const effacer = latitude === null && longitude === null;
  let lat = null;
  let lon = null;
  if (!effacer) {
    lat = Number(latitude);
    lon = Number(longitude);
    if (!positionValide(lat, lon)) {
      return res.status(400).json({ error: 'Position invalide (latitude/longitude requises).' });
    }
  }
  await db.prepare('UPDATE utilisateurs SET latitude = ?, longitude = ? WHERE id = ?').run(lat, lon, req.user.id);
  res.json({ ok: true, latitude: lat, longitude: lon });
});

export default router;
