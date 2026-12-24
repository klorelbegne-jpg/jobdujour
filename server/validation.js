// Schémas Zod aux frontières : toute entrée touchant à l'argent ou à l'état
// d'une mission passe par un schéma strict (champs inconnus rejetés).
import { z } from 'zod';

const montantPositif = z.number().int().positive();
const idPositif = z.number().int().positive();

// Téléphone camerounais : 6XXXXXXXX (9 chiffres) — normalisé côté utils.
const telephone = z.string().trim().min(9).max(15);

export const schemas = {
  // Login volontairement souple : de vieux comptes peuvent avoir des formats
  // de téléphone exotiques — on ne bloque jamais la connexion pour ça.
  // Le hash bcrypt vérifie le mot de passe tel quel (pas de min 8 au login).
  login: z.object({
    telephone: z.string().trim().min(5).max(40),
    mot_de_passe: z.string().min(1).max(128),
  }).strict(),

  register: z.object({
    nom: z.string().trim().min(1).max(50),
    prenom: z.string().trim().min(1).max(50),
    telephone,
    ville: z.string().trim().max(60).optional(),
    quartier: z.string().trim().max(60).optional(),
    mot_de_passe: z.string().min(8).max(72),
    role: z.enum(['client', 'travailleur']),
    competences: z.array(z.string().max(60)).max(50).optional(),
  }).strict(),

  publier: z.object({
    titre: z.string().trim().min(3).max(120),
    categorie: z.string().trim().min(1).max(60),
    description: z.string().trim().max(2000).optional(),
    quartier: z.string().trim().max(60).optional(),
    date_tache: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
    heure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal('')),
    budget: montantPositif,
    whatsapp: z.string().trim().max(20).optional(),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
    photos: z.array(z.string().max(900_000)).min(1).max(3),
  }).strict(),

  // Republier : tous les champs optionnels (on reprend ceux de la mission
  // d'origine côté serveur), seules les photos doivent être valides si fournies.
  publierPartiel: z.object({
    titre: z.string().trim().min(3).max(120).optional(),
    categorie: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().max(2000).optional(),
    quartier: z.string().trim().max(60).optional(),
    date_tache: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
    heure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal('')),
    budget: montantPositif.optional(),
    photos: z.array(z.string().max(900_000)).min(1).max(3).optional(),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
  }).strict(),

  avis: z.object({
    tache_id: idPositif,
    note: z.number().int().min(1).max(5),
    commentaire: z.string().max(1000).optional(),
  }).strict(),

  review: z.object({
    tache_id: idPositif,
    rating: z.number().int().min(1).max(5),
    comment: z.string().max(500).optional(),
  }).strict(),

  litige: z.object({
    motif: z.string().trim().max(500).optional(),
  }).strict(),

  annuler: z.object({
    motif: z.string().trim().max(300).optional(),
  }).strict(),

  verification: z.object({
    justificatif: z.string().startsWith('data:image/').max(3_000_000),
  }).strict(),

  recharge: z.object({
    montant: montantPositif,
    moyen: z.string().optional(),
    numero: z.string().optional(),
  }).strict(),

  retrait: z.object({
    montant: montantPositif,
    moyen: z.string().optional(),
    numero: z.string().optional(),
  }).strict(),
};

/**
 * Valide req.body contre un schéma. Renvoie les données parsées ou undefined
 * après avoir répondu 400 au format cohérent de l'API.
 */
export function valider(schema, req, res) {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) {
    const premier = r.error.issues[0];
    res.status(400).json({
      error: `Données invalides : ${premier?.path?.join('.') || 'corps'} — ${premier?.message || 'format incorrect'}`,
    });
    return null;
  }
  return r.data;
}
