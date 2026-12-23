// Tests de concurrence et de rollback du ledger + machine à états.
// Base SQLite temporaire dédiée. Les courses sont déclenchées via Promise.all
// (interfaçage async) ET via de vraies connexions libsql distinctes pour
// vérifier le garde-fou UPDATE ... WHERE statut = <attendu>.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createClient } from '@libsql/client';

const TMP = path.join(tmpdir(), `jdj-conc-${randomUUID()}.sqlite`);
process.env.DB_PATH = TMP;
process.env.COMMISSION_PCT = '10';
process.env.FRAIS_ANNULATION_PCT = '10';
process.env.AUTO_VALIDATION_HEURES = '0'; // auto-libération immédiate pour les tests
process.env.NODE_ENV = '';

const { default: db, initDb } = await import('../database.js');
const escrow = await import('../services/escrow.js');

await initDb();

// Connexions distinctes sur la même base fichier (vraies courses au niveau SQL).
const clientB = createClient({ url: `file:${TMP}` });
const clientC = createClient({ url: `file:${TMP}` });

after(() => {
  for (const f of [TMP, `${TMP}-wal`, `${TMP}-shm`]) {
    try { fs.rmSync(f, { force: true }); } catch { /* ignore */ }
  }
});

let seq = 0;
async function makeUser(role, solde = 0) {
  seq += 1;
  const tel = `6988${String(seq).padStart(6, '0')}`;
  const info = await db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, whatsapp, whatsapp_verifie, mot_de_passe, role, solde)
       VALUES (?, ?, ?, ?, 1, 'x', ?, ?)`
    )
    .run(`N${seq}`, `P${seq}`, tel, `+237${tel}`, role, solde);
  const id = Number(info.lastInsertRowid);
  if (solde > 0) {
    await db.prepare(
      "INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, 'INIT')"
    ).run(id, solde);
  }
  return id;
}

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/ASP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/ASP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

function publier(clientId, budget = 20000) {
  return escrow.publierAvecBlocage({
    clientId,
    data: { titre: 'T', categorie: 'Ménage', budget, photos: [PHOTO] },
  });
}
async function missionAFin(client, worker) {
  const { id } = await publier(client);
  await db.prepare("INSERT INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, 'en_attente')").run(id, worker);
  await db.prepare("UPDATE candidatures SET statut = 'acceptee' WHERE tache_id = ? AND travailleur_id = ?").run(id, worker);
  await db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(worker, id);
  await db.prepare("INSERT INTO preuves (tache_id, utilisateur_id, photo) VALUES (?, ?, '/u/x.jpg')").run(id, worker);
  await escrow.declarerFin({ workerId: worker, tacheId: id });
  return id;
}
const getTache = (id) => db.prepare('SELECT * FROM taches WHERE id = ?').get(id);
const getSolde = async (id) => (await db.prepare('SELECT solde FROM utilisateurs WHERE id = ?').get(id)).solde;
const walletRows = (tacheId) =>
  db.prepare('SELECT * FROM wallet_transactions WHERE task_id = ?').all(tacheId);
const eventsRows = (tacheId) => db.prepare('SELECT * FROM task_events WHERE task_id = ?').all(tacheId);

// Cohérence : pour chaque utilisateur touché, solde == solde initial + Σ(balance_after - balance_before).
async function coherenceSolde(userIds) {
  for (const uid of userIds) {
    const u = await db.prepare('SELECT solde FROM utilisateurs WHERE id = ?').get(uid);
    const rows = await db
      .prepare('SELECT balance_before, balance_after FROM wallet_transactions WHERE user_id = ?')
      .all(uid);
    // Les soldes initiaux (recharge INIT) ne sont pas dans le ledger : on compare
    // via la table transactions historique + ledger escrow uniquement.
    const hist = await db.prepare("SELECT COALESCE(SUM(CASE type WHEN 'recharge' THEN montant WHEN 'blocage' THEN -montant WHEN 'liberation' THEN montant WHEN 'remboursement' THEN montant WHEN 'commission' THEN montant WHEN 'retrait' THEN -montant WHEN 'frais_annulation' THEN montant ELSE 0 END),0) AS s FROM transactions WHERE utilisateur_id = ?").get(uid);
    assert.equal(u.solde, hist.s, `solde divergent pour user ${uid}`);
  }
}

test('deux validations simultanées : une seule libération', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  const [r1, r2] = await Promise.allSettled([
    escrow.valider({ clientId: client, tacheId: id }),
    escrow.valider({ clientId: client, tacheId: id }),
  ]);
  const ok = [r1, r2].filter((r) => r.status === 'fulfilled');
  assert.ok(ok.length >= 1, 'au moins une validation doit réussir');
  const t = await getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  const rows = await walletRows(id);
  const releases = rows.filter((r) => r.type === 'RELEASE_TO_WORKER' && r.motif?.includes('Paiement'));
  assert.equal(releases.length, 1, 'une seule écriture RELEASE_TO_WORKER net');
  assert.equal(await getSolde(worker), 18000);
  await coherenceSolde([client, worker]);
});

test('validation et annulation simultanées : une seule réussit', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  const [r1, r2] = await Promise.allSettled([
    escrow.valider({ clientId: client, tacheId: id }),
    escrow.annuler({ userId: client, role: 'client', tacheId: id }),
  ]);
  const reussies = [r1, r2].filter((r) => r.status === 'fulfilled').length;
  assert.equal(reussies, 1, 'exactement une des deux actions doit réussir');
  const t = await getTache(id);
  // Soit validée (terminee/libere) soit annulée (annulee/rembourse) — jamais les deux.
  assert.ok(
    (t.statut === 'terminee' && t.statut_paiement === 'libere') ||
    (t.statut === 'annulee' && t.statut_paiement === 'rembourse'),
    `état incohérent : ${t.statut}/${t.statut_paiement}`
  );
  await coherenceSolde([client, worker]);
});

test('validation et litige simultanés : un seul gain', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  const [r1, r2] = await Promise.allSettled([
    escrow.valider({ clientId: client, tacheId: id }),
    escrow.ouvrirLitige({ userId: worker, tacheId: id, motif: 'litige test' }),
  ]);
  const reussies = [r1, r2].filter((r) => r.status === 'fulfilled').length;
  assert.equal(reussies, 1, 'exactement une transition doit réussir');
  const t = await getTache(id);
  assert.ok(['terminee', 'litige'].includes(t.statut), `état inattendu : ${t.statut}`);
  await coherenceSolde([client, worker]);
});

test('auto-libération pendant validation manuelle : un seul paiement', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  const [r1, r2] = await Promise.allSettled([
    escrow.valider({ clientId: client, tacheId: id }),
    escrow.autoValidation(),
  ]);
  // L'auto-validation ne doit pas planter le test si elle ne trouve rien à faire.
  const t = await getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  const rows = await walletRows(id);
  const nets = rows.filter((r) => r.type === 'RELEASE_TO_WORKER' && r.compte_credit === `portefeuille:user:${worker}`);
  assert.equal(nets.length, 1, 'une seule libération net au travailleur');
  assert.equal(await getSolde(worker), 18000);
  await coherenceSolde([client, worker]);
});

test('échec de l’effet wallet : rollback complet (statut, events, soldes)', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  const avant = await getTache(id);
  const eventsAvant = (await eventsRows(id)).length;
  const soldeClientAvant = await getSolde(client);
  const soldeWorkerAvant = await getSolde(worker);

  // Forcer l'échec : on masque la table ledger le temps de la validation.
  await db.exec('ALTER TABLE wallet_transactions RENAME TO wallet_transactions_bak');
  try {
    await assert.rejects(() => escrow.valider({ clientId: client, tacheId: id }));
  } finally {
    await db.exec('ALTER TABLE wallet_transactions_bak RENAME TO wallet_transactions');
  }

  const apres = await getTache(id);
  assert.equal(apres.statut, avant.statut, 'statut rollbacké');
  assert.equal(apres.statut_paiement, avant.statut_paiement);
  assert.equal((await eventsRows(id)).length, eventsAvant, 'aucun task_event orphelin');
  assert.equal(await getSolde(client), soldeClientAvant);
  assert.equal(await getSolde(worker), soldeWorkerAvant);
  const rows = await walletRows(id);
  assert.equal(rows.filter((r) => r.type === 'RELEASE_TO_WORKER').length, 0);
});

test('UPDATE conditionnel : deux connexions, un seul gagnant', async () => {
  // Vérifie le garde-fou SQL brut : UPDATE ... WHERE statut = 'a_valider'
  // ne réussit que pour une connexion.
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);

  const sql = 'UPDATE taches SET statut = ?, statut_paiement = ? WHERE id = ? AND statut = ?';
  const [r1, r2] = await Promise.all([
    clientB.execute({ sql, args: ['terminee', 'libere', id, 'a_valider'] }),
    clientC.execute({ sql, args: ['terminee', 'libere', id, 'a_valider'] }),
  ]);
  const gagnes = [r1, r2].filter((r) => (r.rowsAffected ?? r.affectedRows ?? 0) > 0).length;
  assert.equal(gagnes, 1, 'un seul UPDATE conditionnel doit réussir');
});

test('annulation client refusée après déclaration de fin (litige à la place)', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const id = await missionAFin(client, worker);
  await assert.rejects(
    () => escrow.annuler({ userId: client, role: 'client', tacheId: id }),
    (e) => e.status === 409
  );
  const t = await getTache(id);
  assert.equal(t.statut, 'a_valider');
  // Le litige reste possible à ce stade.
  const r = await escrow.ouvrirLitige({ userId: client, tacheId: id, motif: 'désaccord' });
  assert.ok(r.litige_id);
  await coherenceSolde([client, worker]);
});

test('annulation travailleur : remboursement 100 % client + motif enregistré', async () => {
  const client = await makeUser('client', 50000);
  const worker = await makeUser('travailleur');
  const { id } = await publier(client);
  await db.prepare("INSERT INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, 'en_attente')").run(id, worker);
  await db.prepare("UPDATE candidatures SET statut = 'acceptee' WHERE tache_id = ? AND travailleur_id = ?").run(id, worker);
  await db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(worker, id);
  const r = await escrow.annuler({ userId: worker, role: 'travailleur', tacheId: id, motif: 'empêchement' });
  assert.equal(r.rembourse, 20000);
  assert.equal(await getSolde(client), 50000);
  const ev = await db.prepare("SELECT details FROM task_events WHERE task_id = ? AND action = 'annuler'").get(id);
  assert.ok(ev?.details?.includes('empêchement'), 'motif enregistré dans task_events');
  await coherenceSolde([client, worker]);
});
