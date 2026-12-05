// Provider simulé — succès immédiat, aucun appel réseau.
// Permet de tester tout le pipeline (paiements, webhook, effet sur solde)
// sans compte marchand. En production, PAIEMENT_MODE=cinpay (ou autre).

export async function initier({ reference, montant }) {
  return {
    statut: 'reussi',
    provider_ref: `SIM-${reference}`,
    payment_url: null,
    raw: { simulated: true, montant },
  };
}

// Jamais utilisé : la confirmation est directe à l'initiation.
export async function verifierWebhook() {
  return { ok: false };
}
