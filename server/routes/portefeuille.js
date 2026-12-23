import { Router } from 'express';
import { auth, requireRole } from '../middleware.js';
import { handleAsync } from '../http.js';
import * as escrow from '../services/escrow.js';
import * as paiement from '../services/paiement.js';
import { idempotent, idempotenceTransactionnelle } from '../idempotence.js';
import { schemas, valider } from '../validation.js';

const router = Router();
router.use(auth);

// GET /api/portefeuille — solde + historique paginé
router.get('/', (req, res) =>
  handleAsync(res, async () => escrow.getPortefeuille(req.user.id, req.query.page, req.query.pageSize))
);

// GET /api/portefeuille/paiements — paiements récents (statuts Mobile Money)
router.get('/paiements', (req, res) =>
  handleAsync(res, async () => ({
    paiements: await escrow.listerPaiements(req.user.id, req.query.limit),
  }))
);

// GET /api/portefeuille/paiements/:reference/verifier — sonde le statut RÉEL
// du paiement auprès du prestataire (Orange Money / MTN MoMo via CinetPay) et
// crédite le portefeuille uniquement sur confirmation conforme (montant,
// devise). Réservé au propriétaire du paiement.
router.get('/paiements/:reference/verifier', (req, res) =>
  handleAsync(res, async () => {
    const p = await paiement.getPaiement(req.params.reference);
    if (!p || p.utilisateur_id !== req.user.id) {
      const err = new Error('Paiement introuvable');
      err.status = 404;
      throw err;
    }
    const verdict = await paiement.verifierEtConfirmer(req.params.reference);
    if (verdict.statut === 'reussi') await escrow.appliquerEffetPaiement(verdict.reference);
    return {
      paiement: {
        reference: verdict.reference,
        statut: verdict.statut,
        motif: verdict.motif,
        montant: verdict.montant,
        payment_url: verdict.payment_url,
        solde: (await escrow.getPortefeuille(req.user.id)).solde,
      },
    };
  })
);

// POST /api/portefeuille/recharger — { montant, moyen, numero } (client)
router.post('/recharger', requireRole('client'), idempotenceTransactionnelle('portefeuille:recharger'), (req, res) => {
  const data = valider(schemas.recharge, req, res);
  if (!data) return;
  return handleAsync(res, async () =>
    escrow.recharger({ clientId: req.user.id, montant: data.montant, moyen: data.moyen, numero: data.numero, idem: req.idem })
  );
});

// POST /api/portefeuille/retrait — { montant, moyen, numero } (travailleur)
router.post('/retrait', requireRole('travailleur'), idempotenceTransactionnelle('portefeuille:retrait'), (req, res) => {
  const data = valider(schemas.retrait, req, res);
  if (!data) return;
  return handleAsync(res, async () =>
    escrow.demanderRetrait({ workerId: req.user.id, montant: data.montant, moyen: data.moyen, numero: data.numero, idem: req.idem })
  );
});

export default router;
