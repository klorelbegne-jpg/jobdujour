import { Router } from 'express';
import { auth, requireRole } from '../middleware.js';
import { handle, handleAsync } from '../http.js';
import * as escrow from '../services/escrow.js';

const router = Router();
router.use(auth);

// GET /api/portefeuille — solde + historique paginé
router.get('/', (req, res) =>
  handle(res, () => escrow.getPortefeuille(req.user.id, req.query.page, req.query.pageSize))
);

// GET /api/portefeuille/paiements — paiements récents (statuts Mobile Money)
router.get('/paiements', (req, res) =>
  handle(res, () => ({ paiements: escrow.listerPaiements(req.user.id, req.query.limit) }))
);

// POST /api/portefeuille/recharger — { montant, moyen, numero } (client)
router.post('/recharger', requireRole('client'), (req, res) =>
  handleAsync(res, () =>
    escrow.recharger({
      clientId: req.user.id,
      montant: Number(req.body.montant),
      moyen: req.body.moyen,
      numero: req.body.numero,
    })
  )
);

// POST /api/portefeuille/retrait — { montant, moyen, numero } (travailleur)
router.post('/retrait', requireRole('travailleur'), (req, res) =>
  handleAsync(res, () =>
    escrow.demanderRetrait({
      workerId: req.user.id,
      montant: Number(req.body.montant),
      moyen: req.body.moyen,
      numero: req.body.numero,
    })
  )
);

export default router;
