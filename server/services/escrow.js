// Service de séquestre (escrow) — toute la logique d'argent, isolée des routes.
// Règles : montants calculés côté serveur, entiers > 0, transactions atomiques,
// vérification systématique de statut_paiement (anti double-libération / double
// remboursement), solde jamais négatif.

import db, { tx } from '../database.js';
import { config } from '../config.js';
import * as paiement from './paiement.js';
import { estMoyenValide, normaliserTelephone } from '../utils.js';
import { notifier, notifierTravailleurs } from './notifications.js';

export class EscrowError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const fail = (code, message, status = 400) => {
  throw new EscrowError(code, message, status);
};

const isPosInt = (n) => Number.isInteger(n) && n > 0;

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const nowIso = () => new Date().toISOString();

// --- Requêtes : préparées à l'appel pour rester routées vers la transaction
// courante (AsyncLocalStorage dans database.js) quand on est dans tx(). ---
const qTache = (id) => db.prepare('SELECT * FROM taches WHERE id = ?').get(id);
const qUser = (id) => db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(id);
const qPlatform = () =>
  db.prepare("SELECT id FROM utilisateurs WHERE role = 'admin' ORDER BY id LIMIT 1").get();

async function credit(userId, tacheId, type, montant, reference = null) {
  await db
    .prepare(
      `INSERT INTO transactions (utilisateur_id, tache_id, type, montant, reference)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(userId, tacheId, type, montant, reference);
  await db.prepare('UPDATE utilisateurs SET solde = solde + ? WHERE id = ?').run(montant, userId);
}
async function debit(userId, tacheId, type, montant, reference = null) {
  await db
    .prepare(
      `INSERT INTO transactions (utilisateur_id, tache_id, type, montant, reference)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(userId, tacheId, type, montant, reference);
  await db.prepare('UPDATE utilisateurs SET solde = solde + ? WHERE id = ?').run(-montant, userId);
}

function assertNotSuspended(user) {
  if (!user) fail('UTILISATEUR_INTROUVABLE', 'Utilisateur introuvable', 404);
  if (user.suspendu) fail('COMPTE_SUSPENDU', 'Ce compte est suspendu.', 403);
}

// Libération des fonds (validation client OU automatique). À appeler DANS une tx.
async function libererFonds(tache) {
  const budget = tache.montant_bloque;
  const commission = Math.floor((budget * config.commissionPct) / 100);
  const net = budget - commission;
  const plateforme = await qPlatform();
  if (plateforme) await credit(plateforme.id, tache.id, 'commission', commission, `TACHE-${tache.id}`);
  if (tache.travailleur_id) await credit(tache.travailleur_id, tache.id, 'liberation', net, `TACHE-${tache.id}`);
  await db.prepare(
    "UPDATE taches SET statut = 'terminee', statut_paiement = 'libere', montant_bloque = 0 WHERE id = ?"
  ).run(tache.id);
  return { commission, net };
}

// ======================= PORTEFEUILLE =======================

// Applique l'effet d'un paiement confirmé sur le solde (idempotent via
// effet_applique). Appelé juste après initier() si le provider répond
// 'reussi' tout de suite (simulation), et par le webhook sinon.
export async function appliquerEffetPaiement(reference) {
  return tx(async () => {
    const p = await paiement.getPaiement(reference);
    if (!p || p.statut !== 'reussi' || p.effet_applique) {
      return { applique: false, paiement: p };
    }
    const user = await qUser(p.utilisateur_id);
    if (p.type === 'recharge') {
      await credit(p.utilisateur_id, null, 'recharge', p.montant, p.reference);
    } else {
      if (!user || user.solde < p.montant) {
        await db.prepare("UPDATE paiements SET statut = 'echoue', motif = 'SOLDE_INSUFFISANT' WHERE id = ?").run(p.id);
        return { applique: false, erreur: 'SOLDE_INSUFFISANT', paiement: p };
      }
      await debit(p.utilisateur_id, null, 'retrait', p.montant, p.reference);
    }
    await db.prepare('UPDATE paiements SET effet_applique = 1 WHERE id = ?').run(p.id);
    return { applique: true, paiement: p };
  });
}

// Aucun argent ne peut être « fabriqué » en production : le mode simulation
// (succès immédiat sans débit réel d'un portefeuille Mobile Money) y est refusé.
function assertPaiementProduction() {
  if (process.env.NODE_ENV === 'production' && config.paiementMode === 'simulation') {
    fail(
      'PAIEMENT_NON_CONFIGURE',
      'Paiements réels obligatoires en production : configurez PAIEMENT_MODE et les identifiants du prestataire (CinetPay).',
      503
    );
  }
}

function validerMoyenNumero(moyen, numero) {
  const m = estMoyenValide(moyen) ? moyen : 'orange_money';
  if (m === 'especes') return { moyen: m, numero: null };
  const n = normaliserTelephone(numero);
  if (!/^6\d{8}$/.test(n)) {
    fail('NUMERO_INVALIDE', 'Numéro Mobile Money invalide (format : 6XXXXXXXX).');
  }
  return { moyen: m, numero: n };
}

export async function recharger({ clientId, montant, moyen, numero }) {
  assertPaiementProduction();
  if (!isPosInt(montant)) fail('MONTANT_INVALIDE', 'Le montant doit être un entier positif.');
  if (montant > config.rechargeMax) {
    fail('MONTANT_TOO_HIGH', `La recharge est plafonnée à ${config.rechargeMax} FCFA.`);
  }
  const user = await qUser(clientId);
  assertNotSuspended(user);
  if (user.role !== 'client') fail('ROLE_INVALIDE', 'Réservé aux clients.', 403);

  const { moyen: m, numero: n } = validerMoyenNumero(moyen, numero);
  const p = await paiement.initier({ userId: clientId, type: 'recharge', montant, moyen: m, numero: n });
  if (p.statut === 'reussi') await appliquerEffetPaiement(p.reference);
  return {
    reference: p.reference,
    statut: p.statut,
    payment_url: p.payment_url,
    solde: (await qUser(clientId)).solde,
  };
}

export async function demanderRetrait({ workerId, montant, moyen, numero }) {
  assertPaiementProduction();
  if (!isPosInt(montant)) fail('MONTANT_INVALIDE', 'Le montant doit être un entier positif.');
  if (montant < config.retraitMin) {
    fail('MONTANT_TOO_LOW', `Le retrait minimum est de ${config.retraitMin} FCFA.`);
  }
  const user = await qUser(workerId);
  assertNotSuspended(user);
  if (user.role !== 'travailleur') fail('ROLE_INVALIDE', 'Réservé aux travailleurs.', 403);
  if (user.solde < montant) fail('SOLDE_INSUFFISANT', 'Solde insuffisant pour ce retrait.', 409);

  const { moyen: m, numero: n } = validerMoyenNumero(moyen, numero);
  const p = await paiement.initier({ userId: workerId, type: 'retrait', montant, moyen: m, numero: n });
  if (p.statut === 'reussi') await appliquerEffetPaiement(p.reference);
  return {
    reference: p.reference,
    statut: p.statut,
    payment_url: p.payment_url,
    solde: (await qUser(workerId)).solde,
  };
}

export async function listerPaiements(userId, limit = 10) {
  return paiement.listerPaiements(userId, limit);
}

export async function getPortefeuille(userId, page = 1, pageSize = 20) {
  const user = await qUser(userId);
  if (!user) fail('UTILISATEUR_INTROUVABLE', 'Utilisateur introuvable', 404);
  const p = Math.max(1, Number(page) || 1);
  const size = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const offset = (p - 1) * size;
  const total = (
    await db
      .prepare('SELECT COUNT(*) AS n FROM transactions WHERE utilisateur_id = ?')
      .get(userId)
  ).n;
  const lignes = await db
    .prepare(
      `SELECT id, tache_id, type, montant, reference, date_creation
       FROM transactions WHERE utilisateur_id = ?
       ORDER BY id DESC LIMIT ? OFFSET ?`
    )
    .all(userId, size, offset);
  return { solde: user.solde, total, page: p, pageSize: size, transactions: lignes };
}

// ======================= TÂCHES =======================

export async function publierAvecBlocage({ clientId, data }) {
  const budget = Number(data.budget);
  const titre = clean(data.titre, 120);
  const categorie = clean(data.categorie, 60);
  const description = clean(data.description, 2000);
  const quartier = clean(data.quartier, 60);
  const date_tache = clean(data.date_tache, 10);
  const heure = clean(data.heure, 5);
  const whatsapp = clean(data.whatsapp, 20);

  // Photos de la mission : obligatoires, 1 à 3 images (data URL redimensionnées
  // côté client, ~400 Ko max chacune).
  const photos = Array.isArray(data.photos) ? data.photos : [];
  const photosOk = photos.filter(
    (p) => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p) && p.length <= 900_000
  );
  if (photosOk.length === 0) {
    fail('PHOTO_MANQUANTE', 'Ajoute au moins une photo du travail à réaliser.');
  }
  if (photosOk.length !== photos.length) {
    fail('PHOTO_INVALIDE', 'Une des photos est invalide ou trop lourde (max 3 photos).');
  }
  if (photosOk.length > 3) {
    fail('PHOTO_INVALIDE', 'Maximum 3 photos par tâche.');
  }

  if (!titre || !categorie) fail('CHAMPS_MANQUANTS', 'Titre et catégorie obligatoires.');
  if (!isPosInt(budget)) fail('MONTANT_INVALIDE', 'Le budget doit être un entier positif.');
  if (budget > config.budgetMax) {
    fail('MONTANT_TOO_HIGH', `Le budget est plafonné à ${config.budgetMax} FCFA.`);
  }
  // Position GPS optionnelle (client au moment de la publication).
  const hasLat = data.latitude !== undefined && data.latitude !== null && data.latitude !== '';
  const hasLng = data.longitude !== undefined && data.longitude !== null && data.longitude !== '';
  if (hasLat !== hasLng) fail('POSITION_INCOMPLETE', 'Latitude et longitude doivent être fournies ensemble.');
  const latitude = hasLat ? Number(data.latitude) : null;
  const longitude = hasLng ? Number(data.longitude) : null;
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
    fail('POSITION_INVALIDE', 'Latitude invalide.');
  }
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    fail('POSITION_INVALIDE', 'Longitude invalide.');
  }
  if (date_tache && !DATE_RE.test(date_tache)) fail('DATE_INVALIDE', 'Format de date invalide (AAAA-MM-JJ).');
  if (heure && !HEURE_RE.test(heure)) fail('HEURE_INVALIDE', 'Format d’heure invalide (HH:MM).');

  const result = await tx(async () => {
    const user = await qUser(clientId);
    assertNotSuspended(user);
    if (user.role !== 'client') fail('ROLE_INVALIDE', 'Réservé aux clients.', 403);
    if (!user.whatsapp_verifie) {
      fail('WHATSAPP_NON_VERIFIE', 'Vérifiez votre numéro WhatsApp pour publier une tâche.', 403);
    }
    if (user.solde < budget) {
      fail(
        'SOLDE_INSUFFISANT',
        `Solde insuffisant : ${user.solde} FCFA disponible pour ${budget} FCFA requis.`,
        409
      );
    }
    const info = await db
      .prepare(
        `INSERT INTO taches
           (client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp,
            statut, montant_bloque, statut_paiement, latitude, longitude, photos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente', ?, 'bloque', ?, ?, ?)`
      )
      .run(
        clientId,
        titre,
        categorie,
        description,
        quartier,
        date_tache,
        heure,
        budget,
        whatsapp,
        budget,
        latitude,
        longitude,
        JSON.stringify(photosOk)
      );
    const tacheId = info.lastInsertRowid;
    await debit(clientId, tacheId, 'blocage', budget, `TACHE-${tacheId}`);
    return { id: tacheId, solde: (await qUser(clientId)).solde, montant_bloque: budget };
  });
  // Nouvelle mission visible par les travailleurs ayant la compétence correspondante.
  await notifierTravailleurs(categorie, result.id, {
    titre: 'Nouvelle tâche disponible',
    message: `« ${titre} » — ${quartier || 'Yaoundé'} — ${budget} FCFA.`,
    lien: '/travailleur/taches',
  });
  return result;
}

export async function declarerFin({ workerId, tacheId }) {
  let clientId = null;
  let titre = '';
  const result = await tx(async () => {
    const tache = await qTache(tacheId);
    if (!tache) fail('TACHE_INTROUVABLE', 'Tâche introuvable', 404);
    if (tache.travailleur_id !== workerId) fail('NON_AUTORISE', "Vous n'êtes pas le travailleur retenu.", 403);
    clientId = tache.client_id;
    titre = tache.titre;
    if (tache.statut !== 'en_cours' || tache.statut_paiement !== 'bloque') {
      fail('ETAT_INVALIDE', "Cette tâche ne peut pas être déclarée terminée.", 409);
    }
    // Vérification : au moins une photo de preuve du travail réalisé.
    const nbPreuves = (
      await db
        .prepare('SELECT COUNT(*) AS n FROM preuves WHERE tache_id = ? AND utilisateur_id = ?')
        .get(tacheId, workerId)
    ).n;
    if (nbPreuves === 0) {
      fail('PREUVE_MANQUANTE', 'Ajoutez au moins une photo de preuve avant de déclarer la tâche terminée.');
    }
    await db.prepare(
      "UPDATE taches SET statut = 'a_valider', date_declaration_fin = ? WHERE id = ?"
    ).run(nowIso(), tacheId);
    return { message: 'Fin déclarée. En attente de validation du client.' };
  });
  await notifier(clientId, {
    type: 'fin_declaree',
    titre: 'Mission terminée — à valider',
    message: `Le travailleur a déclaré « ${titre} » terminée. Vérifiez les photos de preuve.`,
    lien: '/client/tableau',
  });
  return result;
}

export async function valider({ clientId, tacheId }) {
  let workerId = null;
  let titre = '';
  const result = await tx(async () => {
    const tache = await qTache(tacheId);
    if (!tache) fail('TACHE_INTROUVABLE', 'Tâche introuvable', 404);
    if (tache.client_id !== clientId) fail('NON_AUTORISE', "Vous n'êtes pas le client de cette tâche.", 403);
    if (tache.statut_paiement !== 'bloque') {
      fail('DEJA_VALIDE', 'Les fonds de cette tâche ont déjà été libérés ou remboursés.', 409);
    }
    if (tache.statut !== 'a_valider') {
      fail('ETAT_INVALIDE', "La tâche doit être en attente de validation.", 409);
    }
    workerId = tache.travailleur_id;
    titre = tache.titre;
    return libererFonds(tache);
  });
  await notifier(workerId, {
    type: 'paiement_recu',
    titre: 'Paiement reçu',
    message: `« ${titre} » validée : ton paiement a été libéré sur ton portefeuille.`,
    lien: '/portefeuille',
  });
  return result;
}

export async function annuler({ userId, role, tacheId }) {
  let autrui = null;
  let titre = '';
  const result = await tx(async () => {
    const tache = await qTache(tacheId);
    if (!tache) fail('TACHE_INTROUVABLE', 'Tâche introuvable', 404);
    autrui = tache.client_id === userId ? tache.travailleur_id : tache.client_id;
    titre = tache.titre;
    if (tache.statut_paiement !== 'bloque') {
      fail('DEJA_REGLE', 'Cette tâche a déjà été réglée.', 409);
    }
    const budget = tache.montant_bloque;
    const estClient = role === 'client' && tache.client_id === userId;
    const estTravailleur = role === 'travailleur' && tache.travailleur_id === userId;
    if (!estClient && !estTravailleur) fail('NON_AUTORISE', 'Action non autorisée.', 403);

    // Avant acceptation d'un travailleur : remboursement intégral.
    if (tache.statut === 'en_attente' || !tache.travailleur_id) {
      if (!estClient) fail('NON_AUTORISE', 'Seul le client peut annuler à cette étape.', 403);
      await credit(tache.client_id, tache.id, 'remboursement', budget, `TACHE-${tache.id}`);
      await db.prepare(
        "UPDATE taches SET statut = 'annulee', statut_paiement = 'rembourse', montant_bloque = 0 WHERE id = ?"
      ).run(tache.id);
      return { rembourse: budget, travailleur: 0 };
    }

    // Après acceptation.
    if (estTravailleur) {
      // Travailleur annule : remboursement intégral au client.
      await credit(tache.client_id, tache.id, 'remboursement', budget, `TACHE-${tache.id}`);
      await db.prepare(
        "UPDATE taches SET statut = 'annulee', statut_paiement = 'rembourse', montant_bloque = 0 WHERE id = ?"
      ).run(tache.id);
      return { rembourse: budget, travailleur: 0 };
    }

    // Client annule après acceptation : frais pour le travailleur, reste remboursé.
    const frais = Math.floor((budget * config.fraisAnnulationPct) / 100);
    const rembourse = budget - frais;
    if (frais > 0) await credit(tache.travailleur_id, tache.id, 'frais_annulation', frais, `TACHE-${tache.id}`);
    await credit(tache.client_id, tache.id, 'remboursement', rembourse, `TACHE-${tache.id}`);
    await db.prepare(
      "UPDATE taches SET statut = 'annulee', statut_paiement = 'rembourse', montant_bloque = 0 WHERE id = ?"
    ).run(tache.id);
    return { rembourse, travailleur: frais };
  });
  if (autrui) {
    await notifier(autrui, {
      type: 'tache_annulee',
      titre: 'Mission annulée',
      message: `« ${titre} » a été annulée. Les fonds bloqués sont remboursés selon les règles.`,
      lien: role === 'travailleur' ? '/travailleur/candidatures' : '/client/tableau',
    });
  }
  return result;
}

export async function ouvrirLitige({ userId, tacheId, motif }) {
  let autrui = null;
  let titre = '';
  const result = await tx(async () => {
    const tache = await qTache(tacheId);
    if (!tache) fail('TACHE_INTROUVABLE', 'Tâche introuvable', 404);
    autrui = tache.client_id === userId ? tache.travailleur_id : tache.client_id;
    titre = tache.titre;
    const concerne = tache.client_id === userId || tache.travailleur_id === userId;
    if (!concerne) fail('NON_AUTORISE', 'Action non autorisée.', 403);
    if (!['en_cours', 'a_valider'].includes(tache.statut) || tache.statut_paiement !== 'bloque') {
      fail('ETAT_INVALIDE', "Un litige ne peut être ouvert qu'à ces étapes.", 409);
    }
    const info = await db
      .prepare('INSERT INTO litiges (tache_id, ouvert_par, motif) VALUES (?, ?, ?)')
      .run(tacheId, userId, motif || '');
    await db.prepare(
      "UPDATE taches SET statut = 'litige', statut_paiement = 'litige' WHERE id = ?"
    ).run(tacheId);
    return { litige_id: info.lastInsertRowid };
  });
  if (autrui) {
    await notifier(autrui, {
      type: 'litige_ouvert',
      titre: 'Litige ouvert',
      message: `Un litige a été ouvert sur « ${titre} ». L'administrateur va trancher.`,
      lien: null,
    });
  }
  return result;
}

export async function trancherLitige({ litigeId, decision }) {
  if (!['rembourser', 'liberer', 'partager'].includes(decision)) {
    fail('DECISION_INVALIDE', 'Décision invalide.');
  }
  let clientId = null;
  let workerId = null;
  let titre = '';
  const result = await tx(async () => {
    const litige = await db.prepare('SELECT * FROM litiges WHERE id = ?').get(litigeId);
    if (!litige) fail('LITIGE_INTROUVABLE', 'Litige introuvable', 404);
    if (litige.statut !== 'ouvert') fail('DEJA_TRANCHE', 'Ce litige est déjà tranché.', 409);
    const tache = await qTache(litige.tache_id);
    if (!tache || tache.statut_paiement !== 'litige') {
      fail('ETAT_INVALIDE', 'Les fonds ne sont plus en litige.', 409);
    }
    clientId = tache.client_id;
    workerId = tache.travailleur_id;
    titre = tache.titre;
    const budget = tache.montant_bloque;
    const plateforme = await qPlatform();

    if (decision === 'rembourser') {
      await credit(tache.client_id, tache.id, 'remboursement', budget, `LITIGE-${litige.id}`);
      await db.prepare(
        "UPDATE taches SET statut = 'annulee', statut_paiement = 'rembourse', montant_bloque = 0 WHERE id = ?"
      ).run(tache.id);
    } else if (decision === 'liberer') {
      const commission = Math.floor((budget * config.commissionPct) / 100);
      const net = budget - commission;
      if (plateforme) await credit(plateforme.id, tache.id, 'commission', commission, `LITIGE-${litige.id}`);
      if (tache.travailleur_id) await credit(tache.travailleur_id, tache.id, 'liberation', net, `LITIGE-${litige.id}`);
      await db.prepare(
        "UPDATE taches SET statut = 'terminee', statut_paiement = 'libere', montant_bloque = 0 WHERE id = ?"
      ).run(tache.id);
    } else {
      // partager : 50 / 50, sans commission.
      const part = Math.floor(budget / 2);
      const reste = budget - part;
      if (tache.travailleur_id) await credit(tache.travailleur_id, tache.id, 'liberation', part, `LITIGE-${litige.id}`);
      await credit(tache.client_id, tache.id, 'remboursement', reste, `LITIGE-${litige.id}`);
      await db.prepare(
        "UPDATE taches SET statut = 'terminee', statut_paiement = 'libere', montant_bloque = 0 WHERE id = ?"
      ).run(tache.id);
    }

    await db.prepare(
      "UPDATE litiges SET statut = 'tranche', decision = ? WHERE id = ?"
    ).run(decision, litige.id);
    return { decision };
  });
  const libelles = {
    rembourser: 'remboursée au client',
    liberer: 'libérée au travailleur',
    partager: 'partagée entre les deux parties',
  };
  const msg = `Le litige sur « ${titre} » a été tranché : fonds ${libelles[decision] || decision}.`;
  await notifier(clientId, { type: 'litige_tranche', titre: 'Litige tranché', message: msg, lien: null });
  if (workerId && workerId !== clientId) {
    await notifier(workerId, { type: 'litige_tranche', titre: 'Litige tranché', message: msg, lien: null });
  }
  return result;
}

// ======================= AUTO-VALIDATION =======================

// Libère les fonds des tâches en a_valider dont le délai est dépassé. Idempotent.
export async function autoValidation() {
  const deadlineMs = config.autoValidationHeures * 3600 * 1000;
  const now = Date.now();
  const candidates = await db
    .prepare(
      "SELECT * FROM taches WHERE statut = 'a_valider' AND statut_paiement = 'bloque' AND date_declaration_fin IS NOT NULL"
    )
    .all();
  let liberees = 0;
  for (const tache of candidates) {
    const decl = Date.parse(tache.date_declaration_fin);
    if (Number.isNaN(decl)) continue;
    if (now - decl >= deadlineMs) {
      await tx(async () => {
        const fresh = await qTache(tache.id);
        if (fresh && fresh.statut === 'a_valider' && fresh.statut_paiement === 'bloque') {
          await libererFonds(fresh);
        }
      });
      liberees += 1;
    }
  }
  return { liberees };
}

export default {
  EscrowError,
  recharger,
  demanderRetrait,
  getPortefeuille,
  listerPaiements,
  appliquerEffetPaiement,
  publierAvecBlocage,
  declarerFin,
  valider,
  annuler,
  ouvrirLitige,
  trancherLitige,
  autoValidation,
};
