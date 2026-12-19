// Configuration centralisée (variables d'environnement + valeurs par défaut).
// Tous les montants sont des entiers FCFA.

const intEnv = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  // Part de commission prélevée à la plateforme sur chaque tâche validée (%).
  commissionPct: intEnv('COMMISSION_PCT', 10),
  // Délai (heures) avant libération automatique des fonds après déclaration de fin.
  autoValidationHeures: intEnv('AUTO_VALIDATION_HEURES', 24),
  // Frais d'annulation versés au travailleur après acceptation (%).
  fraisAnnulationPct: intEnv('FRAIS_ANNULATION_PCT', 10),
  // Montant minimum d'un retrait (FCFA).
  retraitMin: intEnv('RETRAIT_MIN', 1000),
  // Plafond d'une recharge (FCFA).
  rechargeMax: intEnv('RECHARGE_MAX', 1000000),
  // Plafond du budget d'une tâche (FCFA).
  budgetMax: intEnv('BUDGET_MAX', 500000),
  // Montant des recharges Mobile Money simulées créditées aux clients de
  // démonstration (développement uniquement) — les budgets bloqués des annonces
  // de démo sont adossés à ces recharges, jamais à un solde fictif.
  soldeDepartDemo: intEnv('RECHARGE_DEMO', intEnv('SOLDE_DEMO', 50000)),

  // --- WhatsApp Business Cloud (Meta) ---
  // 'simulation' (défaut) : aucun appel Meta, code affiché dans la console serveur.
  whatsappMode: process.env.WHATSAPP_MODE || 'simulation',
  whatsappToken: process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  whatsappTemplateOtp: process.env.WHATSAPP_TEMPLATE_OTP || 'jobdujour_otp',
  whatsappWebhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'jobdujour_verify',
  // App secret Meta (pour valider la signature X-Hub-Signature-256).
  whatsappAppSecret: process.env.WHATSAPP_APP_SECRET || '',
  otpDureeMinutes: intEnv('OTP_DUREE_MINUTES', 10),
  otpMaxEssais: intEnv('OTP_MAX_ESSAIS', 5),
  otpRenvoiSecondes: intEnv('OTP_RENVOI_SECONDES', 60),
  otpMaxParHeure: intEnv('OTP_MAX_PAR_HEURE', 3),

  // --- Paiements (recharge / retrait) ---
  // 'simulation' (défaut) : succès immédiat, aucun appel externe.
  // 'cinpay' : agrégateur CinetPay (Orange Money, MTN MoMo, cartes).
  paiementMode: process.env.PAIEMENT_MODE || 'simulation',
  paiementWebhookSecret: process.env.PAIEMENT_WEBHOOK_SECRET || '',
  // CinetPay — à renseigner pour passer en production.
  cinpayApiKey: process.env.CINPAY_API_KEY || '',
  cinpaySiteId: process.env.CINPAY_SITE_ID || '',
  cinpayReturnUrl: process.env.CINPAY_RETURN_URL || '',
  cinpayNotifyUrl: process.env.CINPAY_NOTIFY_URL || '',
};

export default config;