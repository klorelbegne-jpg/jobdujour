import { Router } from 'express';
import db, { tx } from '../database.js';
import { auth, requireRole } from '../middleware.js';
import { handleAsync } from '../http.js';
import * as escrow from '../services/escrow.js';
import { envoyerNotification } from '../services/whatsapp.js';
import { notifier } from '../services/notifications.js';
import { transition } from '../services/taskStateMachine.js';
import { idempotent, idempotenceTransactionnelle } from '../idempotence.js';
import { schemas, valider } from '../validation.js';
import { distanceKm, positionValide } from '../geo.js';

const router = Router();

// GET /api/taches/publiques — liste publique (champs non sensibles) pour la page
// d'accueil. Déclarée AVANT router.use(auth) : accessible sans connexion.
router.get('/publiques', async (req, res) => {
  const { categorie, quartier, budgetMax } = req.query;
  let sql = `
    SELECT t.id, t.titre, t.categorie, t.description, t.quartier, t.date_tache, t.heure, t.budget,
           (SELECT COUNT(*) FROM candidatures c WHERE c.tache_id = t.id AND c.statut = 'en_attente') AS nb_candidatures
    FROM taches t
    WHERE t.statut = 'en_attente'`;
  const params = [];
  if (categorie) { sql += ' AND t.categorie = ?'; params.push(categorie); }
  if (quartier) { sql += ' AND t.quartier = ?'; params.push(quartier); }
  if (budgetMax) { sql += ' AND t.budget <= ?'; params.push(Number(budgetMax)); }
  // À venir d'abord, expirées ensuite (badge « Expirée » côté client, jamais
  // postulables — bloquées côté serveur dans /postuler).
  sql += ` ORDER BY CASE WHEN t.date_tache IS NULL OR t.date_tache >= date('now') THEN 0 ELSE 1 END,
             t.date_tache ASC, t.heure ASC LIMIT 24`;
  res.json(await db.prepare(sql).all(...params));
});

// GET /api/taches/travailleurs/:id/profil — profil public d'un travailleur.
// Déclarée AVANT router.use(auth) : visible sans connexion. Aucun champ
// sensible exposé (pas de téléphone, pas de mot de passe, pas de position
// précise — seulement ville/quartier).
router.get('/travailleurs/:id/profil', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identifiant invalide' });
  const u = await db
    .prepare(
      `SELECT id, nom, prenom, photo, ville, quartier, bio, is_verified, verified_at, disponibilite
       FROM utilisateurs WHERE id = ? AND role = 'travailleur' AND suspendu = 0`
    )
    .get(id);
  if (!u) return res.status(404).json({ error: 'Travailleur introuvable' });

  const competences = (
    await db
      .prepare(
        `SELECT c.nom FROM competences c
         JOIN travailleur_competences tc ON tc.competence_id = c.id
         WHERE tc.travailleur_id = ? ORDER BY c.nom`
      )
      .all(id)
  ).map((r) => r.nom);

  // Note moyenne : avis (client→travailleur) + reviews bidirectionnels où il est noté.
  const noteAvis = await db
    .prepare('SELECT AVG(note) AS m, COUNT(*) AS n FROM avis WHERE travailleur_id = ?')
    .get(id);
  const noteRev = await db
    .prepare('SELECT AVG(rating) AS m, COUNT(*) AS n FROM reviews WHERE reviewee_id = ?')
    .get(id);
  const totalNotes = (noteAvis.n || 0) + (noteRev.n || 0);
  const noteMoyenne = totalNotes
    ? Math.round((((noteAvis.m || 0) * (noteAvis.n || 0) + (noteRev.m || 0) * (noteRev.n || 0)) / totalNotes) * 10) / 10
    : null;

  const nbMissions = (
    await db
      .prepare("SELECT COUNT(*) AS n FROM taches WHERE travailleur_id = ? AND statut = 'terminee'")
      .get(id)
  ).n;

  res.json({
    ...u,
    competences,
    note_moyenne: noteMoyenne,
    nb_avis: totalNotes,
    nb_missions: nbMissions,
  });
});

router.use(auth); // toutes les autres routes de tâches nécessitent une authentification

// Notification WhatsApp non bloquante (ne casse jamais l'opération principale).
const qUser = db.prepare('SELECT * FROM utilisateurs WHERE id = ?');

// Distance (km, arrondie) entre l'utilisateur connecté et une tâche géolocalisée.
function avecDistance(rows, user) {
  const uOk = user && positionValide(user.latitude, user.longitude);
  for (const r of rows) {
    r.distance_km =
      uOk && r.latitude != null && r.longitude != null
        ? Math.round(distanceKm(user.latitude, user.longitude, r.latitude, r.longitude) * 10) / 10
        : null;
  }
  return rows;
}

async function notify(userId, modele, variables = []) {
  try {
    const u = await qUser.get(userId);
    if (u && u.notifications_opt_in && u.whatsapp_verifie && u.whatsapp) {
      await envoyerNotification(u.whatsapp, modele, variables, { userId });
    }
  } catch {
    /* ignore */
  }
}

// GET /api/taches — liste des tâches du jour (filtres catégorie / quartier / budget / recherche q)
router.get('/', async (req, res) => {
  const { categorie, quartier, budgetMax, q, date } = req.query;
  let sql = `
    SELECT t.*, u.nom AS client_nom, u.prenom AS client_prenom,
           (SELECT COUNT(*) FROM candidatures c WHERE c.tache_id = t.id AND c.statut = 'en_attente') AS nb_candidatures
    FROM taches t
    JOIN utilisateurs u ON u.id = t.client_id
    WHERE t.statut = 'en_attente'`;
  const params = [];
  if (categorie) { sql += ' AND t.categorie = ?'; params.push(categorie); }
  if (quartier) { sql += ' AND t.quartier = ?'; params.push(quartier); }
  if (budgetMax) { sql += ' AND t.budget <= ?'; params.push(Number(budgetMax)); }
  if (date === 'aujourdhui') { sql += " AND t.date_tache = date('now')"; }
  else if (date === 'demain') { sql += " AND t.date_tache = date('now', '+1 day')"; }
  else if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) { sql += ' AND t.date_tache = ?'; params.push(date); }
  if (q && String(q).trim()) {
    sql += ' AND (t.titre LIKE ? OR t.description LIKE ?)';
    const like = `%${String(q).trim()}%`;
    params.push(like, like);
  }
  // À venir d'abord, expirées ensuite (badge « Expirée » côté client).
  // Pagination : ?page=1&pageSize=24 (pageSize plafonné à 48).
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(48, Math.max(1, Number(req.query.pageSize) || 24));
  sql += ` ORDER BY CASE WHEN t.date_tache IS NULL OR t.date_tache >= date('now') THEN 0 ELSE 1 END,
             t.date_tache ASC, t.heure ASC LIMIT ? OFFSET ?`;
  params.push(pageSize, (page - 1) * pageSize);
  let rows = await db.prepare(sql).all(...params);
  // Les photos (data URLs lourdes) ne sont pas utiles dans la liste de browse.
  for (const r of rows) delete r.photos;

  // Géolocalisation : distance pour chaque tâche, filtre "près de moi",
  // tri par proximité sur demande.
  const user = await qUser.get(req.user.id);
  const veutDistance = user && positionValide(user.latitude, user.longitude);
  if (veutDistance) {
    avecDistance(rows, user);
    if (req.query.pres_de_moi === '1') {
      const rayon = Number(req.query.rayon_km) > 0 ? Number(req.query.rayon_km) : 20;
      rows = rows.filter((r) => r.distance_km != null && r.distance_km <= rayon);
    }
    if (req.query.tri === 'distance') {
      rows.sort(
        (a, b) =>
          (a.distance_km ?? Number.MAX_SAFE_INTEGER) - (b.distance_km ?? Number.MAX_SAFE_INTEGER) ||
          String(a.date_tache).localeCompare(String(b.date_tache))
      );
    }
  }
  res.json(rows);
});

// POST /api/taches — créer une tâche (client) + blocage atomique du budget
router.post('/', requireRole('client'), idempotenceTransactionnelle('taches:publier'), (req, res) => {
  const data = valider(schemas.publier, req, res);
  if (!data) return;
  return handleAsync(res, () => escrow.publierAvecBlocage({ clientId: req.user.id, data, idem: req.idem }));
});

// GET /api/taches/client/mes-taches — tâches du client connecté
router.get('/client/mes-taches', requireRole('client'), async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM candidatures c WHERE c.tache_id = t.id) AS nb_candidatures,
              wt.nom AS travailleur_nom, wt.prenom AS travailleur_prenom, wt.telephone AS travailleur_tel
       FROM taches t
       LEFT JOIN utilisateurs wt ON wt.id = t.travailleur_id
       WHERE t.client_id = ?
       ORDER BY t.id DESC`
    )
    .all(req.user.id);
  for (const r of rows) r.photos = parsePhotos(r.photos);
  res.json(rows);
});

function parsePhotos(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// GET /api/taches/travailleur/candidatures — candidatures du travailleur connecté
router.get('/travailleur/candidatures', requireRole('travailleur'), async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT c.id, c.statut, c.date_candidature,
              t.id AS tache_id, t.titre, t.categorie, t.budget, t.quartier, t.date_tache, t.heure,
              t.statut AS statut_tache, t.statut_paiement,
              u.nom AS client_nom, u.prenom AS client_prenom
       FROM candidatures c
       JOIN taches t ON t.id = c.tache_id
       JOIN utilisateurs u ON u.id = t.client_id
       WHERE c.travailleur_id = ?
       ORDER BY c.id DESC`
    )
    .all(req.user.id);
  res.json(rows);
});

// POST /api/taches/candidatures/:id/decision — accepter / refuser une candidature (client)
router.post('/candidatures/:id/decision', requireRole('client'), idempotent('taches:decision'), async (req, res) => {
  const { statut } = req.body; // 'acceptee' | 'refusee'
  if (!['acceptee', 'refusee'].includes(statut)) {
    return res.status(400).json({ error: 'Statut invalide' });
  }
  const cand = await db
    .prepare(
      `SELECT c.id, c.tache_id, c.travailleur_id, c.statut AS statut_cand, t.client_id, t.statut AS statut_tache, t.titre AS tache_titre
       FROM candidatures c JOIN taches t ON t.id = c.tache_id
       WHERE c.id = ?`
    )
    .get(req.params.id);
  if (!cand) return res.status(404).json({ error: 'Candidature introuvable' });
  if (cand.client_id !== req.user.id) return res.status(403).json({ error: 'Non autorisé' });
  if (cand.statut_cand !== 'en_attente') {
    return res.status(409).json({ error: 'Cette candidature a déjà été traitée' });
  }
  if (statut === 'acceptee' && cand.statut_tache !== 'en_attente') {
    return res.status(409).json({ error: "Cette tâche n'accepte plus de candidatures" });
  }

  // Travailleurs dont la candidature passe à "refusée" suite à l'acceptation
  // d'un concurrent : on les relève AVANT la mise à jour en masse.
  const autresRefuses =
    statut === 'acceptee'
      ? await db
          .prepare(
            "SELECT travailleur_id FROM candidatures WHERE tache_id = ? AND id != ? AND statut = 'en_attente'"
          )
          .all(cand.tache_id, cand.id)
      : [];

  await tx(async () => {
    await db.prepare('UPDATE candidatures SET statut = ? WHERE id = ?').run(statut, cand.id);
    if (statut === 'acceptee') {
      const tacheRow = await db.prepare('SELECT * FROM taches WHERE id = ?').get(cand.tache_id);
      await transition({
        tache: tacheRow, action: 'accepter',
        acteur: { id: req.user.id, role: 'client' },
      });
      await db.prepare('UPDATE taches SET travailleur_id = ? WHERE id = ?').run(
        cand.travailleur_id,
        cand.tache_id
      );
      // Les autres candidatures en attente deviennent refusées
      await db.prepare(
        "UPDATE candidatures SET statut = 'refusee' WHERE tache_id = ? AND id != ? AND statut = 'en_attente'"
      ).run(cand.tache_id, cand.id);
    }
  });
  const lien = `/travailleur/taches/${cand.tache_id}`;
  if (statut === 'acceptee') {
    await notifier(cand.travailleur_id, {
      type: 'candidature_acceptee',
      titre: 'Candidature acceptée',
      message: `Ta candidature pour « ${cand.tache_titre} » a été retenue.`,
      lien,
    });
    for (const r of autresRefuses) {
      await notifier(r.travailleur_id, {
        type: 'candidature_refusee',
        titre: 'Candidature non retenue',
        message: `« ${cand.tache_titre} » a été attribuée à un autre travailleur.`,
        lien: '/travailleur/candidatures',
      });
    }
  } else {
    await notifier(cand.travailleur_id, {
      type: 'candidature_refusee',
      titre: 'Candidature refusée',
      message: `Ta candidature pour « ${cand.tache_titre} » n'a pas été retenue.`,
      lien: '/travailleur/candidatures',
    });
  }
  notify(
    cand.travailleur_id,
    statut === 'acceptee' ? 'candidature_acceptee' : 'candidature_refusee',
    []
  );
  res.json({ message: 'Décision enregistrée' });
});

// GET /api/taches/:id/candidatures — candidatures d'une tâche (client propriétaire)
router.get('/:id/candidatures', requireRole('client'), async (req, res) => {
  const tache = await db.prepare('SELECT id FROM taches WHERE id = ? AND client_id = ?').get(req.params.id, req.user.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });

  const rows = await db
    .prepare(
      `SELECT c.id, c.statut, c.date_candidature,
              u.id AS travailleur_id, u.nom, u.prenom, u.telephone, u.photo, u.disponibilite,
              (SELECT AVG(note) FROM avis WHERE travailleur_id = u.id) AS note_moyenne,
              (SELECT COUNT(*) FROM avis WHERE travailleur_id = u.id) AS nb_avis
       FROM candidatures c
       JOIN utilisateurs u ON u.id = c.travailleur_id
       WHERE c.tache_id = ?
       ORDER BY c.date_candidature DESC`
    )
    .all(req.params.id);

  const compStmt = db.prepare(
    `SELECT co.nom FROM competences co
     JOIN travailleur_competences tc ON tc.competence_id = co.id
     WHERE tc.travailleur_id = ?`
  );
  for (const r of rows) r.competences = (await compStmt.all(r.travailleur_id)).map((x) => x.nom);
  // Masquer le téléphone tant que la candidature n'est pas acceptée — le contact
  // passe par la messagerie interne ou le numéro WhatsApp de la tâche.
  for (const r of rows) {
    if (r.statut !== 'acceptee' && r.telephone) {
      r.telephone = r.telephone.replace(/^(.{3}).*(.{2})$/, '$1••• ••• $2');
    }
  }
  res.json(rows);
});

// POST /api/taches/:id/postuler — postuler à une tâche (travailleur, une seule fois)
router.post('/:id/postuler', requireRole('travailleur'), idempotent('taches:postuler'), async (req, res) => {
  const tache = await db.prepare('SELECT * FROM taches WHERE id = ?').get(req.params.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  if (tache.statut !== 'en_attente') {
    return res.status(400).json({ error: "Cette tâche n'accepte plus de candidatures" });
  }
  if (tache.date_tache && tache.date_tache < new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ error: 'Cette tâche est expirée et ne peut plus recevoir de candidature.' });
  }
  const exists = await db
    .prepare('SELECT id FROM candidatures WHERE tache_id = ? AND travailleur_id = ?')
    .get(tache.id, req.user.id);
  if (exists) return res.status(409).json({ error: 'Vous avez déjà postulé à cette tâche' });

  const worker = await qUser.get(req.user.id);
  if (!worker || !worker.whatsapp_verifie) {
    return res
      .status(403)
      .json({ error: 'Vérifiez votre numéro WhatsApp pour postuler.', code: 'WHATSAPP_NON_VERIFIE' });
  }

  await db.prepare("INSERT INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, 'en_attente')").run(
    tache.id,
    req.user.id
  );
  await notifier(tache.client_id, {
    type: 'candidature_recue',
    titre: 'Nouvelle candidature',
    message: `${worker.prenom} a postulé à « ${tache.titre} ».`,
    lien: '/client/tableau',
  });
  notify(tache.client_id, 'candidature_recue', [worker.prenom, tache.titre]);
  res.status(201).json({ message: 'Candidature envoyée' });
});

// POST /api/taches/:id/terminer — le travailleur retenu déclare avoir fini (-> a_valider)
router.post('/:id/terminer', requireRole('travailleur'), idempotent('taches:terminer'), (req, res) =>
  handleAsync(res, () => escrow.declarerFin({ workerId: req.user.id, tacheId: req.params.id }))
);

// POST /api/taches/:id/valider — le client valide et paie (libération des fonds)
router.post('/:id/valider', requireRole('client'), idempotenceTransactionnelle('taches:valider'), (req, res) =>
  handleAsync(res, () => escrow.valider({ clientId: req.user.id, tacheId: req.params.id, idem: req.idem }))
);

// POST /api/taches/:id/annuler — annulation (client ou travailleur retenu)
router.post('/:id/annuler', idempotenceTransactionnelle('taches:annuler'), (req, res) => {
  const data = valider(schemas.annuler, req, res);
  if (!data) return;
  return handleAsync(res, () =>
    escrow.annuler({ userId: req.user.id, role: req.user.role, tacheId: req.params.id, motif: data.motif, idem: req.idem })
  );
});

// POST /api/taches/:id/litige — ouvrir un litige (client ou travailleur concerné)
// POST /api/taches/:id/republier — republier une mission terminée avec le même
// travailleur (client). Corps optionnel : { titre, categorie, budget, date_tache, heure, photos }.
router.post('/:id/republier', requireRole('client'), idempotenceTransactionnelle('taches:republier'), (req, res) => {
  const data = valider(schemas.publierPartiel, req, res);
  if (!data) return;
  return handleAsync(res, () =>
    escrow.republier({ clientId: req.user.id, tacheId: req.params.id, data, idem: req.idem })
  );
});

router.post('/:id/litige', idempotent('taches:litige'), (req, res) => {
  const data = valider(schemas.litige, req, res);
  if (!data) return;
  return handleAsync(res, () =>
    escrow.ouvrirLitige({ userId: req.user.id, tacheId: req.params.id, motif: data.motif })
  );
});

// GET /api/taches/:id — détail d'une tâche (dernière route à paramètre)
router.get('/:id', async (req, res) => {
  const tache = await db
    .prepare(
      `SELECT t.*, u.nom AS client_nom, u.prenom AS client_prenom, u.telephone AS client_tel,
              u.is_verified AS client_verified,
              wt.nom AS travailleur_nom, wt.prenom AS travailleur_prenom, wt.photo AS travailleur_photo,
              wt.is_verified AS travailleur_verified
       FROM taches t
       JOIN utilisateurs u ON u.id = t.client_id
       LEFT JOIN utilisateurs wt ON wt.id = t.travailleur_id
       WHERE t.id = ?`
    )
    .get(req.params.id);
  if (!tache) return res.status(404).json({ error: 'Tâche introuvable' });
  // Le téléphone du compte client n'est visible que par le client lui-même,
  // l'admin et le travailleur retenu (le contact public reste le champ whatsapp).
  const peutVoirTel =
    req.user.role === 'admin' ||
    tache.client_id === req.user.id ||
    tache.travailleur_id === req.user.id;
  if (!peutVoirTel) delete tache.client_tel;
  tache.photos = parsePhotos(tache.photos);
  avecDistance([tache], await qUser.get(req.user.id));
  if (req.user.role === 'travailleur') {
    const cand = await db
      .prepare('SELECT id FROM candidatures WHERE tache_id = ? AND travailleur_id = ?')
      .get(tache.id, req.user.id);
    tache.deja_postule = !!cand;
  }
  res.json(tache);
});

export default router;