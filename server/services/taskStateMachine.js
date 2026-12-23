// Machine à états des missions — matrice unique de transitions.
// Toute route qui change statut/statut_paiement DOIT passer par transition().
// Concurrence : UPDATE ... WHERE statut = <attendu>, échec si 0 ligne.
// Chaque transition écrit task_events (audit trail).
import db from '../database.js';

export class TransitionError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// États canoniques (mapping sur les statuts DB existants — Option A).
export const ETATS = {
  PUBLIEE: 'en_attente',
  ASSIGNEE: 'en_cours',          // ambiguïté DB : en_cours couvre assigné+en cours
  EN_COURS: 'en_cours',
  TERMINEE_PAR_TRAVAILLEUR: 'a_valider',
  VALIDEE_PAR_CLIENT: 'terminee',
  ANNULEE: 'annulee',
  LITIGE: 'litige',
};

/**
 * Matrice des transitions.
 * from   : statuts DB autorisés en entrée
 * to     : { statut, statutPaiement, montantBloque? }
 * roles  : rôles autorisés (ou 'participant' = client/travailleur de la tâche)
 * wallet : description de l'effet ledger (exécuté par l'appelant dans la même tx)
 */
export const TRANSITIONS = {
  publier: {
    from: null, // création — pas d'état source
    to: { statut: 'en_attente', statutPaiement: 'bloque' },
    roles: ['client'],
    wallet: 'DEPOSIT_HOLD',
  },
  accepter: {
    from: ['en_attente'],
    to: { statut: 'en_cours', statutPaiement: 'bloque' },
    roles: ['client'],
    wallet: null,
  },
  terminer: {
    from: ['en_cours'],
    to: { statut: 'a_valider', statutPaiement: 'bloque' },
    roles: ['travailleur'],
    wallet: null,
  },
  valider: {
    from: ['a_valider'],
    to: { statut: 'terminee', statutPaiement: 'libere', montantBloque: 0 },
    roles: ['client'],
    wallet: 'RELEASE_TO_WORKER',
  },
  annuler: {
    from: ['en_attente', 'en_cours'],
    to: { statut: 'annulee', statutPaiement: 'rembourse', montantBloque: 0 },
    roles: ['participant'],
    wallet: 'REFUND_CLIENT',
  },
  litige: {
    from: ['en_cours', 'a_valider'],
    to: { statut: 'litige', statutPaiement: 'litige' },
    roles: ['participant'],
    wallet: null,
  },
  trancherLitige: {
    from: ['litige'],
    to: null, // dépend de la décision : terminee/libere ou annulee/rembourse
    roles: ['admin'],
    wallet: 'SELON_DECISION',
  },
};

/**
 * Applique une transition de façon atomique et concurrente-safe.
 * @param {object} p
 * @param {object} p.tache        ligne taches FRAÎCHE lue dans la tx courante
 * @param {string} p.action       clé de TRANSITIONS
 * @param {object} p.acteur       { id, role } — 'system' pour l'auto-validation
 * @param {object} [p.toOverride] pour trancherLitige : {statut, statutPaiement, montantBloque}
 * @param {string} [p.details]    JSON.stringify pour task_events
 * @returns {Promise<{from:string, to:string}>}
 */
export async function transition({ tache, action, acteur, toOverride = null, details = null }) {
  const regle = TRANSITIONS[action];
  if (!regle) throw new TransitionError('ACTION_INCONNUE', `Action inconnue : ${action}`, 400);

  const from = tache.statut;
  const autorise =
    acteur?.role === 'system' ||
    (regle.roles.includes('participant')
      ? acteur && (acteur.id === tache.client_id || acteur.id === tache.travailleur_id)
      : acteur && regle.roles.includes(acteur.role));
  if (!autorise) {
    throw new TransitionError('NON_AUTORISE', 'Vous ne pouvez pas effectuer cette action.', 403);
  }

  const fromOk = regle.from === null || regle.from.includes(from);
  if (!fromOk) {
    throw new TransitionError('ETAT_INVALIDE', `Action impossible depuis l’état « ${from} ».`, 409);
  }

  const cible = toOverride || regle.to;
  if (!cible) throw new TransitionError('CIBLE_MANQUANTE', 'État cible non défini.', 500);

  // UPDATE conditionnel : 0 ligne = un autre worker a gagné la course.
  const sets = ['statut = ?', 'statut_paiement = ?'];
  const params = [cible.statut, cible.statutPaiement];
  if (cible.montantBloque !== undefined) { sets.push('montant_bloque = ?'); params.push(cible.montantBloque); }
  if (action === 'terminer') { sets.push('date_declaration_fin = ?'); params.push(new Date().toISOString()); }
  params.push(tache.id, from);
  const info = await db
    .prepare(`UPDATE taches SET ${sets.join(', ')} WHERE id = ? AND statut = ?`)
    .run(...params);
  if (!info.changes) {
    throw new TransitionError('CONFLIT_ETAT', 'La tâche a changé d’état entre-temps. Réessaie.', 409);
  }

  await db
    .prepare(
      'INSERT INTO task_events (task_id, from_state, to_state, action, actor_id, details) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(tache.id, from, cible.statut, action, acteur?.id ?? null, details);

  return { from, to: cible.statut, cible };
}
