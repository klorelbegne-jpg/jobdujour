// Orchestrateur des paiements (recharge / retrait) — indépendant du provider.
// Toute la mécanique passe par la table `paiements` : une recharge n'est
// créditée sur le solde QUE lorsque le prestataire atteste du paiement
// (webhook signé ou sondage du statut réel), avec montant et devise
// exactement conformes à la demande. Jamais de confirmation sur la parole
// du client.
import { randomUUID } from 'node:crypto';
import db, { tx } from '../database.js';
import { config } from '../config.js';
import * as simulation from './providers/simulation.js';
import * as cinetpay from './providers/cinetpay.js';

const providers = { simulation, cinetpay };
const provider = () => providers[config.paiementMode] || simulation;

export class PaiementError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const qByRef = db.prepare('SELECT * FROM paiements WHERE reference = ?');
const qById = db.prepare('SELECT * FROM paiements WHERE id = ?');
const insertPaiement = db.prepare(
  `INSERT INTO paiements (utilisateur_id, type, montant, moyen, numero, reference, provider, statut)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente')`
);

export function getPaiement(reference) {
  return qByRef.get(reference);
}

// Crée une demande de paiement et la soumet au provider.
export async function initier({ userId, type, montant, moyen = 'orange_money', numero = null }) {
  const reference = `${type === 'recharge' ? 'PAY' : 'RET'}-${randomUUID()}`;
  const mode = provider().initier ? config.paiementMode : 'simulation';
  const info = insertPaiement.run(userId, type, montant, moyen, numero, reference, mode);
  const id = Number(info.lastInsertRowid);
  try {
    const res = await provider().initier({
      reference,
      userId,
      type,
      montant,
      moyen,
      numero,
      description: `Job du Jour — ${type === 'recharge' ? 'recharge portefeuille' : 'retrait portefeuille'}`,
    });
    db.prepare(
      `UPDATE paiements SET statut = ?, provider_ref = ?, payment_url = ? WHERE id = ?`
    ).run(res.statut || 'en_attente', res.provider_ref || null, res.payment_url || null, id);
  } catch (err) {
    db.prepare("UPDATE paiements SET statut = 'echoue', motif = ? WHERE id = ?").run(
      String(err.message || err).slice(0, 200),
      id
    );
    throw new PaiementError(err.message || 'Le prestataire de paiement a échoué.', err.status || 502);
  }
  return qById.get(id);
}

// Fait transiter un paiement 'en_attente' vers un statut final, en transaction,
// après contrôle du montant et de la devise annoncés par le prestataire.
function trancher(p, verdict) {
  return tx(() => {
    const frais = qByRef.get(p.reference);
    if (!frais || frais.statut !== 'en_attente') return frais || p;
    if (verdict.devise && verdict.devise !== 'XAF') {
      db.prepare(
        "UPDATE paiements SET statut = 'echoue', motif = ?, date_confirmation = datetime('now') WHERE id = ?"
      ).run(`DEVISE_INVALIDE (${verdict.devise})`, p.id);
      return qById.get(p.id);
    }
    if (verdict.montant != null && Number(verdict.montant) !== Number(p.montant)) {
      // Le client a payé un montant différent de la demande : aucun crédit.
      db.prepare(
        "UPDATE paiements SET statut = 'echoue', motif = ?, date_confirmation = datetime('now') WHERE id = ?"
      ).run(`MONTANT_DIVERGENT (${verdict.montant} ≠ ${p.montant})`, p.id);
      return qById.get(p.id);
    }
    if (verdict.statut === 'reussi' || verdict.statut === 'echoue') {
      db.prepare(
        "UPDATE paiements SET statut = ?, motif = ?, date_confirmation = datetime('now') WHERE id = ?"
      ).run(verdict.statut, verdict.motif || null, p.id);
    }
    return qById.get(p.id);
  });
}

// Appelé par le webhook provider : vérifie la signature puis tranche.
// Idempotent (les paiements déjà réglés ne bougent plus).
export async function confirmerWebhook(rawBody, headers = {}) {
  const verif = await provider().verifierWebhook(rawBody, headers);
  if (!verif.ok || !verif.reference) return null;
  const p = qByRef.get(verif.reference);
  if (!p || p.statut !== 'en_attente') return p || null;
  return trancher(p, verif);
}

// Sondage du statut réel auprès du prestataire (route authentifiée du
// portefeuille) : complète le webhook si celui-ci est perdu, et applique
// les mêmes contrôles de montant / devise. Idempotent.
export async function verifierEtConfirmer(reference) {
  const p = qByRef.get(String(reference));
  if (!p) throw new PaiementError('Paiement introuvable.', 404);
  if (p.statut !== 'en_attente') return p;
  let verdict;
  if (typeof provider().verifierStatut === 'function') {
    verdict = await provider().verifierStatut({ reference: p.reference, paiement: p });
  } else {
    // Provider sans sondage actif (simulation déjà réglée à l'initiation).
    verdict = { statut: 'reussi' };
  }
  return trancher(p, verdict);
}

// Historique des paiements d'un utilisateur (pour le frontend).
export function listerPaiements(userId, limit = 10) {
  return db
    .prepare(
      `SELECT id, type, montant, moyen, numero, reference, statut, motif,
              payment_url, date_creation, date_confirmation
       FROM paiements WHERE utilisateur_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(userId, Math.min(50, Math.max(1, Number(limit) || 10)));
}

export default { initier, confirmerWebhook, verifierEtConfirmer, getPaiement, listerPaiements, PaiementError };
