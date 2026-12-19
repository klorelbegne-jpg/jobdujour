// Provider CinetPay (agrégateur : Orange Money, MTN MoMo, cartes).
// Flux recharge : initier() crée une session de paiement et renvoie
// payment_url ; le client paie sur la page CinetPay — le montant est
// réellement débité de son portefeuille Orange Money / MTN MoMo — puis
// CinetPay notifie notify_url (webhook signé) ; à défaut, verifierStatut()
// interroge le statut réel de la transaction côté CinetPay.
//
// Flux retrait : payout vers le numéro Mobile Money ; aucune page de
// paiement — la ligne reste 'en_attente' jusqu'à confirmation du prestataire.
//
// ⚠️ Les noms de champs suivent l'API CinetPay Checkout v2 ; vérifier la
// doc à jour (https://docs.cinetpay.com) avant la mise en production,
// notamment : canaux par moyen de paiement et format exact de la signature.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../../config.js';

const API_URL = 'https://api-checkout.cinetpay.com/v2/payment';
const CHECK_URL = 'https://api-checkout.cinetpay.com/v2/payment/check';

const CHANNELS = {
  orange_money: 'MOBILE_MONEY',
  mtn_momo: 'MOBILE_MONEY',
  especes: 'ALL',
};

// Statuts CinetPay mappés sur nos statuts internes.
const REUSSI = ['ACCEPTED', 'COMPLETED', 'SUCCESS', 'PAID'];
const ECHOUE = ['REFUSED', 'FAILED', 'CANCELLED', 'CANCELED', 'ABANDONED', 'INVALID'];

function assertConfigure() {
  if (!config.cinpayApiKey || !config.cinpaySiteId) {
    const err = new Error('CinetPay non configuré (CINPAY_API_KEY / CINPAY_SITE_ID).');
    err.status = 503;
    throw err;
  }
}

export async function initier({ reference, montant, moyen, description, type }) {
  // Retrait (payout) : versement réel à confirmer par le prestataire.
  if (type === 'retrait') {
    return { statut: 'en_attente', provider_ref: reference, payment_url: null };
  }
  assertConfigure();
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `APIKEY ${config.cinpayApiKey}`,
    },
    body: JSON.stringify({
      apikey: config.cinpayApiKey,
      site_id: config.cinpaySiteId,
      transaction_id: reference,
      amount: montant,
      currency: 'XAF',
      description: description || 'Job du Jour',
      return_url: config.cinpayReturnUrl,
      notify_url: config.cinpayNotifyUrl,
      channels: CHANNELS[moyen] || 'ALL',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || String(json.code) !== '201') {
    const err = new Error(`CinetPay a refusé la transaction (${json?.message || res.status}).`);
    err.status = 502;
    throw err;
  }
  return {
    statut: 'en_attente',
    provider_ref: reference,
    payment_url: json?.data?.payment_url || null,
    raw: json,
  };
}

// Sondage du statut réel de la transaction auprès de CinetPay (filet de
// sécurité si le webhook est perdu) : le montant payé et la devise doivent
// correspondre exactement à ce qui avait été demandé.
export async function verifierStatut({ reference }) {
  assertConfigure();
  const res = await fetch(CHECK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apikey: config.cinpayApiKey,
      site_id: config.cinpaySiteId,
      transaction_id: reference,
    }),
  });
  const json = await res.json().catch(() => ({}));
  const data = json?.data || {};
  const raw = String(data.status || json?.status || '').toUpperCase();
  const montant = data.amount != null ? Number(data.amount) : null;
  const devise = String(data.currency || '').toUpperCase();
  if (devise && devise !== 'XAF') {
    return { statut: 'echoue', montant, motif: `DEVISE_INVALIDE (${devise})` };
  }
  if (REUSSI.includes(raw)) return { statut: 'reussi', montant, motif: null };
  if (ECHOUE.includes(raw)) return { statut: 'echoue', montant, motif: data.message || raw };
  return { statut: 'en_attente', montant, motif: null };
}

// Vérifie la notification serveur-à-serveur de CinetPay.
// La charge utile est signée avec le secret de transaction ; si la signature
// ne peut pas être vérifiée, on REFUSE (jamais de confirmation sur la seule
// base d'un champ 'status' fourni par le client). Le montant annoncé est
// également remonté pour être comparé au montant demandé.
export async function verifierWebhook(rawBody, headers = {}) {
  try {
    const body = JSON.parse(rawBody.toString('utf8'));
    const signature = headers['x-cinetpay-signature'] || body?.signature || '';
    const secret = config.paiementWebhookSecret || config.cinpayApiKey;
    if (!secret || !signature) return { ok: false };
    const attendu = createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(String(attendu), 'utf8');
    const b = Buffer.from(String(signature).replace(/^sha256=/, ''), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false };
    const cpm = body?.data || body;
    const raw = String(cpm?.status || body?.status || '').toUpperCase();
    const statut = REUSSI.includes(raw)
      ? 'reussi'
      : ECHOUE.includes(raw)
        ? 'echoue'
        : 'en_attente';
    return {
      ok: true,
      reference: cpm?.transaction_id || body?.transaction_id || null,
      statut,
      montant: cpm?.amount != null ? Number(cpm.amount) : null,
      devise: String(cpm?.currency || '').toUpperCase(),
      motif: cpm?.message || body?.message || null,
    };
  } catch {
    return { ok: false };
  }
}
