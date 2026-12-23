// Tests automatisés du séquestre (node:test, sans dépendance externe).
// Base SQLite temporaire dédiée (DB_PATH) pour ne pas toucher database.sqlite.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';

const TMP = path.join(tmpdir(), `jdj-test-${randomUUID()}.sqlite`);
process.env.DB_PATH = TMP;
process.env.COMMISSION_PCT = '10';
process.env.FRAIS_ANNULATION_PCT = '10';
process.env.RETRAIT_MIN = '1000';
process.env.NODE_ENV = '';

const { default: db, initDb } = await import('../database.js');
const escrow = await import('../services/escrow.js');
const { config } = await import('../config.js');

await initDb();

after(() => {
  try {
    fs.rmSync(TMP, { force: true });
    fs.rmSync(`${TMP}-wal`, { force: true });
    fs.rmSync(`${TMP}-shm`, { force: true });
  } catch {
    /* ignore */
  }
});

let seq = 0;
async function makeUser(role, solde = 0, suspendu = 0, whatsappVerifie = 1) {
  seq += 1;
  const tel = `6990${String(seq).padStart(6, '0')}`;
  const info = await db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, whatsapp, whatsapp_verifie, mot_de_passe, role, solde, suspendu)
       VALUES (?, ?, ?, ?, ?, 'x', ?, ?, ?)`
    )
    .run(`Nom${seq}`, `P${seq}`, tel, `+237${tel}`, whatsappVerifie, role, solde, suspendu);
  const id = Number(info.lastInsertRowid);
  // Modèle un solde initial déjà rechargé : la somme des transactions == solde.
  if (solde > 0) {
    await db.prepare(
      "INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, 'INIT')"
    ).run(id, solde);
  }
  return id;
}

const PHOTO_TEST = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/ASP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/ASP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

function publier(clientId, budget) {
  return escrow.publierAvecBlocage({
    clientId,
    data: { titre: 'Tâche test', categorie: 'Ménage', budget, photos: [PHOTO_TEST] },
  });
}

async function postuler(tacheId, workerId) {
  await db.prepare(
    "INSERT OR IGNORE INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, 'en_attente')"
  ).run(tacheId, workerId);
}

async function accepter(tacheId, workerId) {
  await db.prepare("UPDATE candidatures SET statut = 'acceptee' WHERE tache_id = ? AND travailleur_id = ?").run(
    tacheId,
    workerId
  );
  await db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(workerId, tacheId);
}

const getTache = async (id) => db.prepare('SELECT * FROM taches WHERE id = ?').get(id);

// declarerFin exige au moins une photo de preuve : on en dépose une factice.
async function preuve(tacheId, workerId) {
  await db.prepare(
    "INSERT INTO preuves (tache_id, utilisateur_id, photo) VALUES (?, ?, '/uploads/test.jpg')"
  ).run(tacheId, workerId);
}
const getSolde = async (id) => (await db.prepare('SELECT solde FROM utilisateurs WHERE id = ?').get(id)).solde;

// Somme signée des transactions d'un utilisateur (doit toujours == solde).
async function signedSum(userId) {
  const rows = await db.prepare('SELECT type, montant FROM transactions WHERE utilisateur_id = ?').all(userId);
  const sign = {
    recharge: 1,
    retrait: -1,
    blocage: -1,
    liberation: 1,
    remboursement: 1,
    commission: 1,
    frais_annulation: 1,
  };
  return rows.reduce((s, r) => s + sign[r.type] * r.montant, 0);
}

test('blocage atomique : crée la tâche, débite le client, marque bloqué', async () => {
  const client = await makeUser('client', 50000);
  const res = await publier(client, 20000);
  const t = await getTache(res.id);
  assert.equal(t.statut_paiement, 'bloque');
  assert.equal(t.montant_bloque, 20000);
  assert.equal(t.statut, 'en_attente');
  assert.equal(await getSolde(client), 30000);
  assert.equal(await signedSum(client), await getSolde(client));
});

test('solde insuffisant : refus explicite, aucune tâche créée, solde inchangé', async () => {
  const client = await makeUser('client', 5000);
  await assert.rejects(
    () => publier(client, 8000),
    (e) => e.code === 'SOLDE_INSUFFISANT'
  );
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM taches WHERE client_id = ?').get(client)).n;
  assert.equal(count, 0);
  assert.equal(await getSolde(client), 5000);
});

test('cycle complet + double validation idempotente', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur', 0);
  const plateforme = (await db.prepare("SELECT id FROM utilisateurs WHERE role='admin' LIMIT 1").get()).id;
  const soldePlateformeAvant = await getSolde(plateforme);

  const { id } = await publier(client, 20000);
  await postuler(id, worker);
  await accepter(id, worker);

  await preuve(id, worker);

  await escrow.declarerFin({ workerId: worker, tacheId: id });
  assert.equal((await getTache(id)).statut, 'a_valider');

  const r = await escrow.valider({ clientId: client, tacheId: id });
  assert.equal(r.commission, 2000);
  assert.equal(r.net, 18000);

  const t = await getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  assert.equal(t.montant_bloque, 0);
  assert.equal(await getSolde(worker), 18000);
  assert.equal(await getSolde(plateforme), soldePlateformeAvant + 2000);
  assert.equal(await getSolde(client), 30000); // déjà débité au blocage
  assert.equal(await signedSum(worker), await getSolde(worker));
  assert.equal(await signedSum(client), await getSolde(client));

  // Retry après succès : renvoie le résultat initial, aucune écriture en double.
  const walletAvant = (await db.prepare('SELECT COUNT(*) AS n FROM wallet_transactions').get()).n;
  const r2 = await escrow.valider({ clientId: client, tacheId: id });
  assert.equal(r2.deja_valide, true);
  assert.equal(await getSolde(worker), 18000);
  assert.equal(
    (await db.prepare('SELECT COUNT(*) AS n FROM wallet_transactions').get()).n,
    walletAvant
  );
});

test('fin de tâche refusée sans photo de preuve', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur', 0);
  const { id } = await publier(client, 10000);
  await postuler(id, worker);
  await accepter(id, worker);
  await assert.rejects(
    () => escrow.declarerFin({ workerId: worker, tacheId: id }),
    (e) => e.code === 'PREUVE_MANQUANTE'
  );
  assert.equal((await getTache(id)).statut, 'en_cours');
  await preuve(id, worker);
  await escrow.declarerFin({ workerId: worker, tacheId: id });
  assert.equal((await getTache(id)).statut, 'a_valider');
});

test('annulation avant acceptation : remboursement intégral', async () => {
  const client = await makeUser('client', 50000);
  const res = await publier(client, 12000);
  const r = await escrow.annuler({ userId: client, role: 'client', tacheId: res.id });
  assert.equal(r.rembourse, 12000);
  const t = await getTache(res.id);
  assert.equal(t.statut, 'annulee');
  assert.equal(t.statut_paiement, 'rembourse');
  assert.equal(await getSolde(client), 50000);
  assert.equal(await signedSum(client), await getSolde(client));
});

test('annulation après acceptation par le client : frais travailleur + reste remboursé', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur', 0);
  const { id } = await publier(client, 20000);
  await postuler(id, worker);
  await accepter(id, worker);

  const r = await escrow.annuler({ userId: client, role: 'client', tacheId: id });
  assert.equal(r.travailleur, 2000); // 10%
  assert.equal(r.rembourse, 18000);
  assert.equal(await getSolde(client), 48000);
  assert.equal(await getSolde(worker), 2000);
  assert.equal((await getTache(id)).statut_paiement, 'rembourse');
});

test('annulation après acceptation par le travailleur : remboursement intégral', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur', 0);
  const { id } = await publier(client, 20000);
  await postuler(id, worker);
  await accepter(id, worker);

  const r = await escrow.annuler({ userId: worker, role: 'travailleur', tacheId: id });
  assert.equal(r.rembourse, 20000);
  assert.equal(r.travailleur, 0);
  assert.equal(await getSolde(client), 50000);
  assert.equal(await getSolde(worker), 0);
});

test('libération automatique après délai', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur', 0);
  const { id } = await publier(client, 10000);
  await postuler(id, worker);
  await accepter(id, worker);
  await preuve(id, worker);
  await escrow.declarerFin({ workerId: worker, tacheId: id });

  // Force la déclaration de fin à il y a 25 h (> 24 h par défaut).
  const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  await db.prepare('UPDATE taches SET date_declaration_fin = ? WHERE id = ?').run(old, id);

  const r = await escrow.autoValidation();
  assert.ok(r.liberees >= 1);
  const t = await getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  assert.equal(await getSolde(worker), 9000); // 10000 - 10%
  // Idempotent : un second passage ne libère rien de plus.
  const r2 = await escrow.autoValidation();
  assert.equal(r2.liberees, 0);
});

test('litige : fonds bloqués puis tranchés (rembourser / liberer / partager)', async () => {
  // rembourser
  const c1 = await makeUser('client', 50000);
  const w1 = await makeUser('travailleur', 0);
  const t1 = (await publier(c1, 20000)).id;
  await postuler(t1, w1);
  await accepter(t1, w1);
  await preuve(t1, w1);
  await escrow.declarerFin({ workerId: w1, tacheId: t1 });
  const l1 = await escrow.ouvrirLitige({ userId: c1, tacheId: t1, motif: 'Travail incomplet' });
  assert.equal((await getTache(t1)).statut_paiement, 'litige');
  await escrow.trancherLitige({ litigeId: l1.litige_id, decision: 'rembourser' });
  assert.equal(await getSolde(c1), 50000);
  assert.equal(await getSolde(w1), 0);
  await assert.rejects(
    () => escrow.trancherLitige({ litigeId: l1.litige_id, decision: 'liberer' }),
    (e) => e.code === 'DEJA_TRANCHE'
  );

  // liberer
  const c2 = await makeUser('client', 50000);
  const w2 = await makeUser('travailleur', 0);
  const t2 = (await publier(c2, 20000)).id;
  await postuler(t2, w2);
  await accepter(t2, w2);
  await preuve(t2, w2);
  await escrow.declarerFin({ workerId: w2, tacheId: t2 });
  const l2 = await escrow.ouvrirLitige({ userId: w2, tacheId: t2, motif: 'Client de mauvaise foi' });
  await escrow.trancherLitige({ litigeId: l2.litige_id, decision: 'liberer' });
  assert.equal(await getSolde(w2), 18000);

  // partager
  const c3 = await makeUser('client', 50000);
  const w3 = await makeUser('travailleur', 0);
  const t3 = (await publier(c3, 20000)).id;
  await postuler(t3, w3);
  await accepter(t3, w3);
  await preuve(t3, w3);
  await escrow.declarerFin({ workerId: w3, tacheId: t3 });
  const l3 = await escrow.ouvrirLitige({ userId: c3, tacheId: t3, motif: 'Désaccord' });
  await escrow.trancherLitige({ litigeId: l3.litige_id, decision: 'partager' });
  assert.equal(await getSolde(w3), 10000);
  assert.equal(await getSolde(c3), 40000); // 50000 - 20000 + 10000
});

test('publication refusée si WhatsApp non vérifié', async () => {
  const client = await makeUser('client', 50000, 0, 0);
  await assert.rejects(() => publier(client, 1000), (e) => e.code === 'WHATSAPP_NON_VERIFIE');
  assert.equal(await getSolde(client), 50000);
});

test('compte suspendu : ne peut ni recharger, ni publier, ni retirer', async () => {
  const client = await makeUser('client', 1000, 1);
  await assert.rejects(() => escrow.recharger({ clientId: client, montant: 5000 }), (e) => e.code === 'COMPTE_SUSPENDU');
  await assert.rejects(() => publier(client, 100), (e) => e.code === 'COMPTE_SUSPENDU');
  const worker = await makeUser('travailleur', 5000, 1);
  await assert.rejects(() => escrow.demanderRetrait({ workerId: worker, montant: 2000 }), (e) => e.code === 'COMPTE_SUSPENDU');
});

test('recharge et retrait : plafond, minimum et cohérence du solde', async () => {
  const client = await makeUser('client', 0);
  await escrow.recharger({ clientId: client, montant: 30000, moyen: 'especes' });
  assert.equal(await getSolde(client), 30000);
  assert.equal(await signedSum(client), await getSolde(client));
  await assert.rejects(
    () => escrow.recharger({ clientId: client, montant: config.rechargeMax + 1, moyen: 'especes' }),
    (e) => e.code === 'MONTANT_TOO_HIGH'
  );

  const worker = await makeUser('travailleur', 5000);
  await assert.rejects(
    () => escrow.demanderRetrait({ workerId: worker, montant: 500 }),
    (e) => e.code === 'MONTANT_TOO_LOW'
  );
  await escrow.demanderRetrait({ workerId: worker, montant: 2000, moyen: 'especes' });
  assert.equal(await getSolde(worker), 3000);
  assert.equal(await signedSum(worker), await getSolde(worker));
});

test('recharge : prestataire confirmé avant tout crédit de solde', async () => {
  const client = await makeUser('client', 0);
  await escrow.recharger({ clientId: client, montant: 5000, moyen: 'especes' });
  const p = await db.prepare('SELECT * FROM paiements WHERE utilisateur_id = ? ORDER BY id DESC LIMIT 1').get(client);
  assert.equal(p.type, 'recharge');
  assert.equal(p.statut, 'reussi');
  assert.equal(p.effet_applique, 1);
  assert.equal(await getSolde(client), 5000);
  assert.equal(await signedSum(client), await getSolde(client));
});

test('paiement simulé interdit en production', async () => {
  const client = await makeUser('client', 0);
  process.env.NODE_ENV = 'production';
  try {
    await assert.rejects(
      () => escrow.recharger({ clientId: client, montant: 5000, moyen: 'especes' }),
      (e) => e.code === 'PAIEMENT_NON_CONFIGURE'
    );
  } finally {
    process.env.NODE_ENV = '';
  }
  assert.equal(await getSolde(client), 0);
});

test('données de démo : budgets adossés à des recharges réelles (file paiements)', async () => {
  // Aucun solde fictif : plus aucune ligne 'SOLDE_DEMO' dans le journal.
  const fictifs = (await db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE reference = 'SOLDE_DEMO'").get()).n;
  assert.equal(fictifs, 0);
  // Chaque budget bloqué d'une tâche de démo est couvert par des recharges
  // confirmées ('reussi', effet appliqué) du client concerné.
  const demoPhones = ['670000010', '670000011', '670000012', '670000013'];
  for (const tel of demoPhones) {
    const u = await db.prepare('SELECT id FROM utilisateurs WHERE telephone = ?').get(tel);
    const recharge = (await db
      .prepare("SELECT COALESCE(SUM(montant), 0) AS s FROM paiements WHERE utilisateur_id = ? AND type = 'recharge' AND statut = 'reussi' AND effet_applique = 1")
      .get(u.id)).s;
    const bloque = (await db
      .prepare("SELECT COALESCE(SUM(montant), 0) AS s FROM transactions WHERE utilisateur_id = ? AND type = 'blocage'")
      .get(u.id)).s;
    assert.ok(recharge >= bloque, `recharges (${recharge}) < budgets bloqués (${bloque}) pour ${tel}`);
    // Les recharges du journal référencent bien un paiement confirmé.
    const refs = await db
      .prepare("SELECT DISTINCT reference FROM transactions WHERE utilisateur_id = ? AND type = 'recharge'")
      .all(u.id);
    for (const { reference } of refs) {
      const p = await db
        .prepare("SELECT statut, effet_applique FROM paiements WHERE reference = ? AND type = 'recharge'")
        .get(reference);
      assert.ok(p, `recharge sans paiement associé (${reference})`);
      assert.equal(p.statut, 'reussi');
      assert.equal(p.effet_applique, 1);
    }
  }
});

test('données de démo : budgets réellement bloqués et soldes expliqués', async () => {
  // Chaque tâche fictive est dans un état escrow cohérent (jamais 'aucun').
  const demoPhones = ['670000010', '670000011', '670000012', '670000013'];
  const marques = demoPhones.map(() => '?').join(',');
  const taches = await db
    .prepare(
      `SELECT t.statut, t.statut_paiement, t.montant_bloque, t.budget
       FROM taches t JOIN utilisateurs u ON u.id = t.client_id
       WHERE u.telephone IN (${marques})`
    )
    .all(...demoPhones);
  assert.ok(taches.length >= 10, 'annonces de démonstration attendues');
  for (const t of taches) {
    assert.ok(
      ['bloque', 'libere'].includes(t.statut_paiement),
      `statut_paiement inattendu : ${t.statut_paiement}`
    );
    if (t.statut_paiement === 'bloque') {
      assert.equal(t.montant_bloque, t.budget);
      assert.ok(['en_attente', 'en_cours', 'a_valider'].includes(t.statut));
    } else {
      assert.equal(t.montant_bloque, 0);
      assert.equal(t.statut, 'terminee');
    }
  }
  // La tâche terminée de démo a payé le travailleur (net de commission).
  const sarah = await db.prepare("SELECT id, solde FROM utilisateurs WHERE telephone = '670000022'").get();
  const netAttendu = 8000 - Math.floor((8000 * config.commissionPct) / 100);
  assert.equal(sarah.solde, netAttendu);
  // Invariant global : pour tout compte, somme signée des transactions == solde.
  for (const u of await db.prepare('SELECT id, solde FROM utilisateurs').all()) {
    assert.equal(await signedSum(u.id), u.solde, `journal incohérent pour l'utilisateur ${u.id}`);
  }
});

test('données de démo : la tâche en cours parcourt le cycle escrow complet', async () => {
  // La tâche "Maçonnerie" seedée en_cours doit pouvoir être terminée puis validée.
  const tache = await db
    .prepare("SELECT t.id, t.client_id, t.travailleur_id FROM taches t JOIN utilisateurs u ON u.id = t.client_id WHERE t.statut = 'en_cours' AND u.telephone = '670000010'")
    .get();
  assert.ok(tache, 'tâche de démo en cours attendue');
  const soldeClientAvant = await getSolde(tache.client_id);
  const soldeWorkerAvant = await getSolde(tache.travailleur_id);
  await preuve(tache.id, tache.travailleur_id);
  await escrow.declarerFin({ workerId: tache.travailleur_id, tacheId: tache.id });
  const r = await escrow.valider({ clientId: tache.client_id, tacheId: tache.id });
  const budget = (await getTache(tache.id)).budget;
  assert.equal(r.net, budget - Math.floor((budget * config.commissionPct) / 100));
  assert.equal(await getSolde(tache.travailleur_id), soldeWorkerAvant + r.net);
  assert.equal(await getSolde(tache.client_id), soldeClientAvant); // déjà débité au blocage
});
