// Service WhatsApp Business Cloud (Meta) — OTP + notifications.
// Aucune bibliothèque non officielle : appels directs à l'API Graph via fetch.
// Mode 'simulation' (défaut) : aucun appel réseau, le code est affiché côté serveur.

import { randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from '../database.js';
import { config } from '../config.js';

export class WhatsappError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

const nowStr = () => new Date().toISOString().slice(0, 19);
const plusMs = (ms) => new Date(Date.now() + ms).toISOString().slice(0, 19);
// whatsapp_envois.date_creation est rempli par SQLite datetime('now') →
// format 'YYYY-MM-DD HH:MM:SS'. Les comparaisons lexicographiques exigent
// donc ce même format (un 'T' rendrait toute comparaison fausse).
const sqliteNow = (ms = 0) =>
  new Date(Date.now() + ms).toISOString().slice(0, 19).replace('T', ' ');

// --- Normalisation E.164 Cameroun (+237 + 9 chiffres) ---
export function normaliserNumero(input) {
  if (typeof input !== 'string') throw new WhatsappError('NUMERO_INVALIDE', 'Numéro WhatsApp invalide.');
  let s = input.trim().replace(/[\s().-]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (/^\+?237\d{9}$/.test(s)) {
    const digits = s.replace(/^\+/, '');
    return `+237${digits.slice(3)}`;
  }
  // Numéro local à 9 chiffres (commence par 6 au Cameroun).
  if (/^6\d{8}$/.test(s)) return `+237${s}`;
  throw new WhatsappError('NUMERO_INVALIDE', 'Numéro invalide. Format attendu : 6XXXXXXXX (+237).');
}

// --- Limitation de débit (60 s de renvoi + N/heure par numéro/user/IP) ---
const qCountNumero = db.prepare(
  'SELECT COUNT(*) AS n FROM whatsapp_envois WHERE numero = ? AND date_creation >= ?'
);
const qCountUser = db.prepare(
  'SELECT COUNT(*) AS n FROM whatsapp_envois WHERE utilisateur_id = ? AND date_creation >= ?'
);
const qCountIp = db.prepare(
  'SELECT COUNT(*) AS n FROM whatsapp_envois WHERE ip = ? AND date_creation >= ?'
);
const qLastNumero = db.prepare(
  'SELECT date_creation FROM whatsapp_envois WHERE numero = ? ORDER BY id DESC LIMIT 1'
);
const insertEnvoi = db.prepare(
  'INSERT INTO whatsapp_envois (numero, utilisateur_id, ip) VALUES (?, ?, ?)'
);

async function assertLimiteDebit(numero, userId, ip) {
  const now = nowStr();
  const last = await qLastNumero.get(numero);
  if (last) {
    const ecart = Date.parse(`${last.date_creation.replace(' ', 'T')}Z`) - Date.parse(`${now.replace(' ', 'T')}Z`);
    const restant = Math.ceil((config.otpRenvoiSecondes * 1000 + ecart) / 1000);
    if (restant > 0) {
      throw new WhatsappError('RENVOI_TROP_TOT', `Patientez ${restant} s avant de renvoyer un code.`, 429, {
        retryAfter: restant,
      });
    }
  }
  const cutoff = sqliteNow(-3600 * 1000);
  const nNum = (await qCountNumero.get(numero, cutoff)).n;
  const nUser = userId ? (await qCountUser.get(userId, cutoff)).n : 0;
  const nIp = ip ? (await qCountIp.get(ip, cutoff)).n : 0;
  if (nNum >= config.otpMaxParHeure || nUser >= config.otpMaxParHeure || nIp >= config.otpMaxParHeure) {
    throw new WhatsappError('TROP_DE_ENVOIS', 'Trop de demandes. Réessayez plus tard.', 429);
  }
  await insertEnvoi.run(numero, userId ?? null, ip ?? null);
}

// --- Appel API Graph (ou simulation) ---
async function callMeta(payload) {
  if (config.whatsappMode === 'simulation') return { simulated: true };
  if (!config.whatsappToken || !config.whatsappPhoneNumberId) {
    throw new WhatsappError('NON_CONFIGURE', 'WhatsApp non configuré (token / phone id manquant).', 503);
  }
  const url = `https://graph.facebook.com/v20.0/${config.whatsappPhoneNumberId}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.whatsappToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    // 190 / 131026 / 131047 … = numéro non joignable / pas sur WhatsApp.
    throw new WhatsappError('NON_JOIGNABLE', 'Ce numéro ne semble pas être sur WhatsApp.', 422);
  }
  return res.json();
}

const templatePayload = (numero, name, params) => ({
  messaging_product: 'whatsapp',
  to: numero,
  type: 'template',
  template: {
    name,
    language: { code: 'fr' },
    components: [{ type: 'body', parameters: (params || []).map((text) => ({ type: 'text', text: String(text) })) }],
  },
});

// --- Envoi d'un code de vérification ---
const insertVerif = db.prepare(
  `INSERT INTO verifications_whatsapp (utilisateur_id, numero, code_hash, expire_le)
   VALUES (?, ?, ?, ?)`
);
const qVerifActive = db.prepare(
  `SELECT * FROM verifications_whatsapp
   WHERE numero = ? AND verifie = 0 AND expire_le >= ?
   ORDER BY id DESC LIMIT 1`
);

export async function envoyerCodeVerification(numero, { userId = null, ip = null } = {}) {
  const n = normaliserNumero(numero);
  await assertLimiteDebit(n, userId, ip);

  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const codeHash = bcrypt.hashSync(code, 10);
  const expire = plusMs(config.otpDureeMinutes * 60 * 1000);
  await insertVerif.run(userId, n, codeHash, expire);

  await callMeta(templatePayload(n, config.whatsappTemplateOtp, [code]));

  const simulation = config.whatsappMode === 'simulation';
  if (simulation) {
    // Mode démo : le code est aussi renvoyé dans la réponse pour que l'app
    // reste utilisable sans accès aux logs serveur.
    console.log(`  [WhatsApp simulation] code OTP pour ${n} : ${code} (expire ${expire})`);
  }
  return { ok: true, numero: n, expireLe: expire, simulation, code: simulation ? code : undefined };
}

// --- Vérification du code ---
const setVerifie = db.prepare('UPDATE verifications_whatsapp SET verifie = 1 WHERE id = ?');
const bumpEssais = db.prepare('UPDATE verifications_whatsapp SET essais = essais + 1 WHERE id = ?');
const setUserWhatsapp = db.prepare(
  'UPDATE utilisateurs SET whatsapp = ?, whatsapp_verifie = 1 WHERE id = ?'
);

export async function verifierCode(numero, code, { userId = null } = {}) {
  let n;
  try {
    n = normaliserNumero(numero);
  } catch {
    throw new WhatsappError('NUMERO_INVALIDE', 'Numéro invalide.');
  }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    throw new WhatsappError('CODE_INVALIDE', 'Code à 6 chiffres requis.');
  }
  const row = await qVerifActive.get(n, nowStr());
  if (!row) throw new WhatsappError('CODE_EXPIRE', 'Code expiré ou introuvable. Demandez un nouveau code.', 410);
  if (row.essais >= config.otpMaxEssais) {
    throw new WhatsappError('TROP_ESSAIS', 'Trop d’essais. Demandez un nouveau code.', 429);
  }
  if (!bcrypt.compareSync(code.trim(), row.code_hash)) {
    await bumpEssais.run(row.id);
    if (row.essais + 1 >= config.otpMaxEssais) {
      throw new WhatsappError('TROP_ESSAIS', 'Trop d’essais. Demandez un nouveau code.', 429);
    }
    throw new WhatsappError('CODE_INVALIDE', 'Code incorrect.', 400);
  }
  await setVerifie.run(row.id);
  if (userId) await setUserWhatsapp.run(n, userId);
  return { ok: true, numero: n };
}

// --- Notification (non bloquante) ---
const insertNotif = db.prepare(
  'INSERT INTO notifications_whatsapp (utilisateur_id, modele, statut, erreur) VALUES (?, ?, ?, ?)'
);

export async function envoyerNotification(numero, modele, variables = [], { userId = null } = {}) {
  try {
    const n = normaliserNumero(numero);
    await callMeta(templatePayload(n, modele, variables));
    if (config.whatsappMode === 'simulation') {
      console.log(`  [WhatsApp simulation] notification "${modele}" -> ${n}`);
    }
    await insertNotif.run(userId, modele, 'envoye', null);
    return true;
  } catch (err) {
    // Un échec WhatsApp ne doit jamais casser l'opération principale.
    console.error(`  [WhatsApp] échec notification "${modele}" :`, err.code || err.message);
    try {
      await insertNotif.run(userId, modele, 'echec', String(err.code || err.message));
    } catch {
      /* ignore */
    }
    return false;
  }
}

// --- Validation de signature Meta (X-Hub-Signature-256) ---
export function verifierSignatureMeta(rawBody, signatureHeader) {
  if (!config.whatsappAppSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  try {
    const attendu = createHmac('sha256', config.whatsappAppSecret).update(rawBody).digest('hex');
    const recu = signatureHeader.slice('sha256='.length);
    const a = Buffer.from(attendu, 'hex');
    const b = Buffer.from(recu, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export default {
  normaliserNumero,
  envoyerCodeVerification,
  verifierCode,
  envoyerNotification,
  verifierSignatureMeta,
  WhatsappError,
};