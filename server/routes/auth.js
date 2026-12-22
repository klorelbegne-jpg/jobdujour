import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../database.js';
import { auth, JWT_SECRET } from '../middleware.js';
import { cleanStr, normaliserTelephone } from '../utils.js';

const router = Router();

// Anti brute-force : 10 tentatives / 10 min par IP+téléphone (mémoire, suffisant
// pour un déploiement mono-instance ; à remplacer par Redis si multi-instance).
const tentatives = new Map(); // clé -> [timestamps]
const MAX_TENTATIVES = 10;
const FENETRE_MS = 10 * 60 * 1000;

function limiter(req, res, next) {
  const cle = `${req.ip}|${req.body?.telephone || ''}`;
  const now = Date.now();
  const liste = (tentatives.get(cle) || []).filter((t) => now - t < FENETRE_MS);
  if (liste.length >= MAX_TENTATIVES) {
    return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
  }
  liste.push(now);
  tentatives.set(cle, liste);
  if (tentatives.size > 5000) {
    for (const [k, v] of tentatives) {
      if (v.every((t) => now - t >= FENETRE_MS)) tentatives.delete(k);
    }
  }
  next();
}

const publicUser = (row) => ({
  id: row.id,
  nom: row.nom,
  prenom: row.prenom,
  telephone: row.telephone,
  ville: row.ville,
  quartier: row.quartier,
  role: row.role,
  photo: row.photo,
  disponibilite: row.disponibilite,
  solde: row.solde ?? 0,
  latitude: row.latitude ?? null,
  longitude: row.longitude ?? null,
});

const TEL_INSCRIPTION = /^6\d{8}$/; // mobile camerounais : 9 chiffres commençant par 6
const MOT_DE_PASSE_MIN = 6;
const MOT_DE_PASSE_MAX = 72; // limite bcrypt

// POST /api/auth/register
router.post('/register', limiter, async (req, res) => {
  const nom = cleanStr(req.body?.nom, 50);
  const prenom = cleanStr(req.body?.prenom, 50);
  const telephone = normaliserTelephone(req.body?.telephone);
  const ville = cleanStr(req.body?.ville, 60) || 'Yaoundé';
  const quartier = cleanStr(req.body?.quartier, 60);
  const mot_de_passe = typeof req.body?.mot_de_passe === 'string' ? req.body.mot_de_passe : '';
  const role = req.body?.role;
  const competences = Array.isArray(req.body?.competences)
    ? req.body.competences.filter((c) => typeof c === 'string').slice(0, 50)
    : [];

  if (!nom || !prenom || !telephone || !mot_de_passe || !role) {
    return res.status(400).json({ error: 'Champs obligatoires manquants' });
  }
  if (!TEL_INSCRIPTION.test(telephone)) {
    return res.status(400).json({ error: 'Numéro de téléphone invalide (format : 6XXXXXXXX).' });
  }
  if (mot_de_passe.length < MOT_DE_PASSE_MIN) {
    return res.status(400).json({ error: `Le mot de passe doit contenir au moins ${MOT_DE_PASSE_MIN} caractères.` });
  }
  if (mot_de_passe.length > MOT_DE_PASSE_MAX) {
    return res.status(400).json({ error: 'Le mot de passe est trop long.' });
  }
  if (!['client', 'travailleur'].includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide' });
  }
  const exists = await db.prepare('SELECT id FROM utilisateurs WHERE telephone = ?').get(telephone);
  if (exists) {
    return res.status(409).json({ error: 'Ce numéro de téléphone est déjà utilisé' });
  }

  const hash = bcrypt.hashSync(mot_de_passe, 10);
  const info = await db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, ville, quartier, mot_de_passe, role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(nom, prenom, telephone, ville, quartier, hash, role);
  const userId = info.lastInsertRowid;

  if (role === 'travailleur' && competences.length) {
    const findComp = db.prepare('SELECT id FROM competences WHERE nom = ?');
    const link = db.prepare('INSERT OR IGNORE INTO travailleur_competences (travailleur_id, competence_id) VALUES (?, ?)');
    for (const nomComp of competences) {
      const comp = await findComp.get(nomComp.slice(0, 60));
      if (comp) await link.run(userId, comp.id);
    }
  }

  const row = await db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(userId);
  const token = jwt.sign({ id: row.id, role: row.role }, JWT_SECRET, { expiresIn: '7d' });
  res.status(201).json({ token, user: publicUser(row) });
});

// POST /api/auth/login
router.post('/login', limiter, async (req, res) => {
  const telephone = normaliserTelephone(req.body?.telephone);
  const brut = typeof req.body?.telephone === 'string' ? req.body.telephone.trim() : '';
  const mot_de_passe = typeof req.body?.mot_de_passe === 'string' ? req.body.mot_de_passe : '';
  if (!telephone || !mot_de_passe) {
    return res.status(400).json({ error: 'Téléphone et mot de passe requis' });
  }
  // D'abord la forme canonique, sinon la saisie brute (anciens comptes au format exotique).
  let row = await db.prepare('SELECT * FROM utilisateurs WHERE telephone = ?').get(telephone);
  if (!row && brut && brut !== telephone) {
    row = await db.prepare('SELECT * FROM utilisateurs WHERE telephone = ?').get(brut);
  }
  if (!row || !bcrypt.compareSync(mot_de_passe, row.mot_de_passe)) {
    return res.status(401).json({ error: 'Téléphone ou mot de passe incorrect' });
  }
  if (row.suspendu) {
    return res.status(403).json({ error: 'Ce compte a été suspendu. Contacte l’administrateur.' });
  }
  const token = jwt.sign({ id: row.id, role: row.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: publicUser(row) });
});

// GET /api/auth/me
router.get('/me', auth, async (req, res) => {
  const row = await db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(req.user.id);
  if (!row) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json(publicUser(row));
});

export default router;