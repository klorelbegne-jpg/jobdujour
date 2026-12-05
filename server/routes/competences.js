import { Router } from 'express';
import db from '../database.js';

const router = Router();

// GET /api/competences
router.get('/', (req, res) => {
  const rows = db.prepare('SELECT id, nom FROM competences ORDER BY nom').all();
  res.json(rows);
});

export default router;