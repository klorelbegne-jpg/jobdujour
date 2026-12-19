// Provider simulé — succès immédiat, aucun appel réseau.
// Réservé au développement local (escrow refuse tout paiement simulé en
// production) : permet de tester le pipeline sans compte marchand.

export async function initier({ reference, montant }) {
  return {
    statut: 'reussi',
    provider_ref: `SIM-${reference}`,
    payment_url: null,
    raw: { simulated: true, montant },
  };
}

// Sondage : un paiement simulé est réputé réglé dès l'initiation.
export async function verifierStatut() {
  return { statut: 'reussi', montant: null, motif: null };
}

// Jamais utilisé : la confirmation est directe à l'initiation.
export async function verifierWebhook() {
  return { ok: false };
}
