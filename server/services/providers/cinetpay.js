// Provider CinetPay (agrégateur : Orange Money, MTN MoMo, cartes).
// Flux : initier() crée une session de paiement et renvoie payment_url ;
// le client paie sur la page CinetPay ; CinetPay rappelle notify_url
// (webhook) avec le statut → confirmerWebhook() le vérifie.
//
// ⚠️ Les noms de champs suivent l'API CinetPay Checkout v2 ; vérifier la
// doc à jour (https://docs.cinetpay.com) avant la mise en production,
// notamment : canaux par moyen de paiement et format exact de la signature.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../../config.js';

const API_URL = 'https://api-checkout.cinetpay.com/v2/payment';

const CHANNELS = {
  orange_money: 'MOBILE_MONEY',
  mtn_momo: 'MOBILE_MONEY',
  especes: 'ALL',
};

export async function initier({ reference, montant, moyen, description }) {
  if (!config.cinpayApiKey || !config.cinpaySiteId) {
    const err = new Error('CinetPay non configuré (CINPAY_API_KEY / CINPAY_SITE_ID).');
    err.status = 503;
    throw err;
  }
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

// Vérifie la notification serveur-à-serveur de CinetPay.
// CinetPay signe la charge utile avec le secret de transaction ; si la
// signature ne peut pas être vérifiée, on REFUSE (jamais de confirmation
// sur la seule base d'un champ 'status' fourni par le client).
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
    const statut = String(body?.status || body?.data?.status || '').toUpperCase();
    const reussi = ['ACCEPTED', 'SUCCESS', 'PAID', 'COMPLETED'].includes(statut);
    return {
      ok: true,
      reference: body?.transaction_id || body?.data?.transaction_id || null,
      statut: reussi ? 'reussi' : 'echoue',
      motif: body?.message || body?.data?.message || null,
    };
  } catch {
    return { ok: false };
  }
}
