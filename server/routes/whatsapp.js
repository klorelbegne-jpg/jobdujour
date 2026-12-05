import { Router } from 'express';
import { auth } from '../middleware.js';
import { handleAsync } from '../http.js';
import { config } from '../config.js';
import * as whatsapp from '../services/whatsapp.js';

// Route principale (JSON, authentifiée).
const router = Router();
router.use(auth);

// POST /api/whatsapp/envoyer-code — { numero }
router.post('/envoyer-code', (req, res) =>
  handleAsync(res, async () =>
    whatsapp.envoyerCodeVerification(req.body.numero, { userId: req.user.id, ip: req.ip })
  )
);

// POST /api/whatsapp/verifier-code — { numero, code }
router.post('/verifier-code', (req, res) =>
  handleAsync(res, async () =>
    whatsapp.verifierCode(req.body.numero, req.body.code, { userId: req.user.id })
  )
);

// Webhook Meta (corps brut, non authentifié — validé par signature).
export const webhookRouter = Router();

// GET — vérification du webhook par Meta.
webhookRouter.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === config.whatsappWebhookVerifyToken) {
    return res.status(200).send(challenge);
  }
  return res.status(403).json({ error: 'Vérification échouée' });
});

// POST — réception des statuts de livraison.
webhookRouter.post('/', (req, res) => {
  const signature = req.headers['x-hub-signature-256'];
  if (!whatsapp.verifierSignatureMeta(req.body, signature)) {
    return res.status(403).json({ error: 'Signature invalide' });
  }
  try {
    const payload = JSON.parse(req.body.toString('utf8'));
    // On journalise simplement les statuts (livraison / lecture / échec).
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const statuses = change.value?.statuses || [];
        for (const s of statuses) {
          console.log(`  [WhatsApp webhook] ${s.id} -> ${s.status}`);
        }
      }
    }
  } catch {
    /* corps non JSON : ignore */
  }
  return res.status(200).json({ ok: true });
});

export default router;