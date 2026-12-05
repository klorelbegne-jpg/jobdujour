// Utilitaires partagés (validation de chaînes, téléphones…)

export const cleanStr = (v, max = 100) =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

// Canonicalise un numéro camerounais : conserve uniquement les chiffres,
// retire l'indicatif +237 / 00237 quand il est présent. Reste compatible
// avec les anciens comptes stockés tels quels (pas de rejet au login).
export function normaliserTelephone(input) {
  if (typeof input !== 'string') return '';
  let s = input.trim().replace(/[\s().\-]/g, '').replace(/^\+/, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('237') && s.length === 12) s = s.slice(3);
  return /^\d+$/.test(s) ? s : '';
}

export const MOYENS_PAIEMENT = ['orange_money', 'mtn_momo', 'especes'];
export const estMoyenValide = (m) => MOYENS_PAIEMENT.includes(m);
