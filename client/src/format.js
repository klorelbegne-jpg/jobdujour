// Formatage FCFA (entiers, sans décimales) et libellés des paiements / transactions.

export function formatFCFA(n) {
  const v = Number(n) || 0;
  return `${v.toLocaleString('fr-FR')} FCFA`;
}

// Badge de statut_paiement d'une tâche.
export const PAIEMENT = {
  aucun: { label: 'Aucun paiement', tone: 'slate' },
  bloque: { label: 'Bloqué', tone: 'orange' },
  libere: { label: 'Libéré', tone: 'green' },
  rembourse: { label: 'Remboursé', tone: 'blue' },
  litige: { label: 'Litige', tone: 'red' },
};

// Libellé + couleur + signe (pour l'historique du portefeuille).
export const TRANSACTION = {
  recharge: { label: 'Recharge', tone: 'green', sign: 1 },
  blocage: { label: 'Blocage de fonds', tone: 'orange', sign: -1 },
  liberation: { label: 'Libération des fonds', tone: 'green', sign: 1 },
  remboursement: { label: 'Remboursement', tone: 'blue', sign: 1 },
  commission: { label: 'Commission plateforme', tone: 'violet', sign: 1 },
  retrait: { label: 'Retrait', tone: 'red', sign: -1 },
  frais_annulation: { label: "Frais d'annulation", tone: 'orange', sign: 1 },
};

// Libellés des statuts de tâche.
export const STATUT_TACHE = {
  en_attente: 'En attente',
  en_cours: 'En cours',
  a_valider: 'À valider',
  terminee: 'Terminée',
  annulee: 'Annulée',
  litige: 'Litige',
};