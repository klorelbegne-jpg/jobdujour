import jwt from 'jsonwebtoken';
import db from './database.js';

// Secret JWT : obligatoire en production (refus de démarrer), fallback de
// développement uniquement hors production.
export const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production' ? null : 'jobdujour_secret_a_changer');
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET est obligatoire : définissez la variable d’environnement.');
}
const qSuspendu = db.prepare('SELECT suspendu FROM utilisateurs WHERE id = ?');

// Vérifie le token JWT, le compte (suspension) et attache req.user = { id, role }
export async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token manquant' });
  }
  const token = header.slice(7);
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    const row = await qSuspendu.get(req.user.id);
    if (!row) return res.status(401).json({ error: 'Compte introuvable' });
    if (row.suspendu) {
      return res.status(403).json({ error: 'Ce compte a été suspendu. Contacte l’administrateur.' });
    }
    next();
  } catch {
    return res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

// Restreint l'accès à certains rôles
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    next();
  };
}