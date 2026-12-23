// Ledger financier — écritures immuables, double entrée (compte_debit/compte_credit),
// idempotence par clé UNIQUE, soldes calculés dans la transaction courante.
import db from '../database.js';

export class WalletError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Écrit une ligne du ledger et met à jour le solde de l'utilisateur.
 * À appeler DANS une tx() — jamais seul.
 * @param {object} p
 * @param {number} p.userId        utilisateur dont le solde bouge
 * @param {number|null} p.taskId
 * @param {'DEPOSIT_HOLD'|'RELEASE_TO_WORKER'|'REFUND_CLIENT'|'SPLIT_LITIGATION'|'ADJUSTMENT'} p.type
 * @param {number} p.montant       entier > 0
 * @param {string} p.compteDebit   ex. 'portefeuille:user:12', 'sequestre:tache:42'
 * @param {string} p.compteCredit  ex. 'portefeuille:user:34', 'plateforme:commissions'
 * @param {string} p.cle           idempotency_key (UNIQUE — un doublon lève WalletError)
 * @param {string} [p.motif]
 * @param {'debit'|'credit'} p.sens  sens sur le solde de userId
 */
export async function ecrireLigne({ userId, taskId = null, type, montant, compteDebit, compteCredit, cle, motif = null, sens }) {
  if (!Number.isInteger(montant) || montant <= 0) {
    throw new WalletError('MONTANT_INVALIDE', 'Le montant doit être un entier positif.');
  }
  const user = await db.prepare('SELECT solde FROM utilisateurs WHERE id = ?').get(userId);
  if (!user) throw new WalletError('UTILISATEUR_INTROUVABLE', 'Utilisateur introuvable', 404);
  const avant = user.solde;
  const apres = sens === 'debit' ? avant - montant : avant + montant;
  if (apres < 0) {
    throw new WalletError('SOLDE_INSUFFISANT', 'Solde insuffisant.', 409);
  }
  try {
    await db
      .prepare(
        `INSERT INTO wallet_transactions
           (user_id, task_id, type, amount_fcfa, compte_debit, compte_credit,
            balance_before, balance_after, idempotency_key, motif)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(userId, taskId, type, montant, compteDebit, compteCredit, avant, apres, cle, motif);
  } catch (err) {
    if (String(err?.message || err).includes('UNIQUE')) {
      throw new WalletError('DEJA_APPLIQUE', 'Cette écriture a déjà été enregistrée.', 409);
    }
    throw err;
  }
  await db.prepare('UPDATE utilisateurs SET solde = ? WHERE id = ?').run(apres, userId);
  return { avant, apres };
}

/** Commission plateforme : fonction pure, taux figé sur la tâche à la publication. */
export function commissionPour(budget, pct) {
  return Math.floor((budget * pct) / 100);
}
