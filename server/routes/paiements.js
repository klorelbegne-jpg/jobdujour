import { Router } from 'express';
import * as paiement from '../services/paiement.js';
import * as escrow from '../services/escrow.js';

// Webhook provider de paiement (CinetPay…) — corps brut pour la signature.
// Monte dans index.js AVANT express.json avec express.raw.
export const webhookRouter = Router();

webhookRouter.post('/', async (req, res) => {
  try {
    const p = await paiement.confirmerWebhook(req.body, req.headers);
    if (p?.reference && p.statut === 'reussi') {
      await escrow.appliquerEffetPaiement(p.reference);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('  [paiements webhook] erreur :', err.message);
    res.status(500).json({ error: 'Erreur interne' });
  }
});
// GET — confort : certains prestataires sondent notify_url en GET.
webhookRouter.get('/', (req, res) => res.json({ ok: true }));

export default webhookRouter;
