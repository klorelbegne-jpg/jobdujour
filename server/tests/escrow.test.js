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

const { default: db } = await import('../database.js');
const escrow = await import('../services/escrow.js');
const { config } = await import('../config.js');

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
function makeUser(role, solde = 0, suspendu = 0, whatsappVerifie = 1) {
  seq += 1;
  const tel = `6990${String(seq).padStart(6, '0')}`;
  const info = db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, whatsapp, whatsapp_verifie, mot_de_passe, role, solde, suspendu)
       VALUES (?, ?, ?, ?, ?, 'x', ?, ?, ?)`
    )
    .run(`Nom${seq}`, `P${seq}`, tel, `+237${tel}`, whatsappVerifie, role, solde, suspendu);
  const id = Number(info.lastInsertRowid);
  // Modèle un solde initial déjà rechargé : la somme des transactions == solde.
  if (solde > 0) {
    db.prepare(
      "INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, 'INIT')"
    ).run(id, solde);
  }
  return id;
}

function publier(clientId, budget) {
  return escrow.publierAvecBlocage({
    clientId,
    data: { titre: 'Tâche test', categorie: 'Ménage', budget },
  });
}

function postuler(tacheId, workerId) {
  db.prepare(
    "INSERT OR IGNORE INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, 'en_attente')"
  ).run(tacheId, workerId);
}

function accepter(tacheId, workerId) {
  db.prepare("UPDATE candidatures SET statut = 'acceptee' WHERE tache_id = ? AND travailleur_id = ?").run(
    tacheId,
    workerId
  );
  db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(workerId, tacheId);
}

const getTache = (id) => db.prepare('SELECT * FROM taches WHERE id = ?').get(id);
const getSolde = (id) => db.prepare('SELECT solde FROM utilisateurs WHERE id = ?').get(id).solde;

// Somme signée des transactions d'un utilisateur (doit toujours == solde).
function signedSum(userId) {
  const rows = db.prepare('SELECT type, montant FROM transactions WHERE utilisateur_id = ?').all(userId);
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

test('blocage atomique : crée la tâche, débite le client, marque bloqué', () => {
  const client = makeUser('client', 50000);
  const res = publier(client, 20000);
  const t = getTache(res.id);
  assert.equal(t.statut_paiement, 'bloque');
  assert.equal(t.montant_bloque, 20000);
  assert.equal(t.statut, 'en_attente');
  assert.equal(getSolde(client), 30000);
  assert.equal(signedSum(client), getSolde(client));
});

test('solde insuffisant : refus explicite, aucune tâche créée, solde inchangé', () => {
  const client = makeUser('client', 5000);
  assert.throws(
    () => publier(client, 8000),
    (e) => e.code === 'SOLDE_INSUFFISANT'
  );
  const count = db.prepare('SELECT COUNT(*) AS n FROM taches WHERE client_id = ?').get(client).n;
  assert.equal(count, 0);
  assert.equal(getSolde(client), 5000);
});

test('cycle complet + double validation idempotente', () => {
  const client = makeUser('client', 50000);
  const worker = makeUser('travailleur', 0);
  const plateforme = db.prepare("SELECT id FROM utilisateurs WHERE role='admin' LIMIT 1").get().id;

  const { id } = publier(client, 20000);
  postuler(id, worker);
  accepter(id, worker);

  escrow.declarerFin({ workerId: worker, tacheId: id });
  assert.equal(getTache(id).statut, 'a_valider');

  const r = escrow.valider({ clientId: client, tacheId: id });
  assert.equal(r.commission, 2000);
  assert.equal(r.net, 18000);

  const t = getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  assert.equal(t.montant_bloque, 0);
  assert.equal(getSolde(worker), 18000);
  assert.equal(getSolde(plateforme), 2000);
  assert.equal(getSolde(client), 30000); // déjà débité au blocage
  assert.equal(signedSum(worker), getSolde(worker));
  assert.equal(signedSum(client), getSolde(client));

  // Double validation -> refus, pas de nouveau paiement.
  assert.throws(
    () => escrow.valider({ clientId: client, tacheId: id }),
    (e) => e.code === 'DEJA_VALIDE'
  );
  assert.equal(getSolde(worker), 18000);
});

test('annulation avant acceptation : remboursement intégral', () => {
  const client = makeUser('client', 50000);
  const res = publier(client, 12000);
  const r = escrow.annuler({ userId: client, role: 'client', tacheId: res.id });
  assert.equal(r.rembourse, 12000);
  const t = getTache(res.id);
  assert.equal(t.statut, 'annulee');
  assert.equal(t.statut_paiement, 'rembourse');
  assert.equal(getSolde(client), 50000);
  assert.equal(signedSum(client), getSolde(client));
});

test('annulation après acceptation par le client : frais travailleur + reste remboursé', () => {
  const client = makeUser('client', 50000);
  const worker = makeUser('travailleur', 0);
  const { id } = publier(client, 20000);
  postuler(id, worker);
  accepter(id, worker);

  const r = escrow.annuler({ userId: client, role: 'client', tacheId: id });
  assert.equal(r.travailleur, 2000); // 10%
  assert.equal(r.rembourse, 18000);
  assert.equal(getSolde(client), 48000);
  assert.equal(getSolde(worker), 2000);
  assert.equal(getTache(id).statut_paiement, 'rembourse');
});

test('annulation après acceptation par le travailleur : remboursement intégral', () => {
  const client = makeUser('client', 50000);
  const worker = makeUser('travailleur', 0);
  const { id } = publier(client, 20000);
  postuler(id, worker);
  accepter(id, worker);

  const r = escrow.annuler({ userId: worker, role: 'travailleur', tacheId: id });
  assert.equal(r.rembourse, 20000);
  assert.equal(r.travailleur, 0);
  assert.equal(getSolde(client), 50000);
  assert.equal(getSolde(worker), 0);
});

test('libération automatique après délai', () => {
  const client = makeUser('client', 50000);
  const worker = makeUser('travailleur', 0);
  const { id } = publier(client, 10000);
  postuler(id, worker);
  accepter(id, worker);
  escrow.declarerFin({ workerId: worker, tacheId: id });

  // Force la déclaration de fin à il y a 25 h (> 24 h par défaut).
  const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  db.prepare('UPDATE taches SET date_declaration_fin = ? WHERE id = ?').run(old, id);

  const r = escrow.autoValidation();
  assert.ok(r.liberees >= 1);
  const t = getTache(id);
  assert.equal(t.statut, 'terminee');
  assert.equal(t.statut_paiement, 'libere');
  assert.equal(getSolde(worker), 9000); // 10000 - 10%
  // Idempotent : un second passage ne libère rien de plus.
  const r2 = escrow.autoValidation();
  assert.equal(r2.liberees, 0);
});

test('litige : fonds bloqués puis tranchés (rembourser / liberer / partager)', () => {
  // rembourser
  const c1 = makeUser('client', 50000);
  const w1 = makeUser('travailleur', 0);
  const t1 = publier(c1, 20000).id;
  postuler(t1, w1);
  accepter(t1, w1);
  escrow.declarerFin({ workerId: w1, tacheId: t1 });
  const l1 = escrow.ouvrirLitige({ userId: c1, tacheId: t1, motif: 'Travail incomplet' });
  assert.equal(getTache(t1).statut_paiement, 'litige');
  escrow.trancherLitige({ litigeId: l1.litige_id, decision: 'rembourser' });
  assert.equal(getSolde(c1), 50000);
  assert.equal(getSolde(w1), 0);
  assert.throws(
    () => escrow.trancherLitige({ litigeId: l1.litige_id, decision: 'liberer' }),
    (e) => e.code === 'DEJA_TRANCHE'
  );

  // liberer
  const c2 = makeUser('client', 50000);
  const w2 = makeUser('travailleur', 0);
  const t2 = publier(c2, 20000).id;
  postuler(t2, w2);
  accepter(t2, w2);
  escrow.declarerFin({ workerId: w2, tacheId: t2 });
  const l2 = escrow.ouvrirLitige({ userId: w2, tacheId: t2, motif: 'Client de mauvaise foi' });
  escrow.trancherLitige({ litigeId: l2.litige_id, decision: 'liberer' });
  assert.equal(getSolde(w2), 18000);

  // partager
  const c3 = makeUser('client', 50000);
  const w3 = makeUser('travailleur', 0);
  const t3 = publier(c3, 20000).id;
  postuler(t3, w3);
  accepter(t3, w3);
  escrow.declarerFin({ workerId: w3, tacheId: t3 });
  const l3 = escrow.ouvrirLitige({ userId: c3, tacheId: t3, motif: 'Désaccord' });
  escrow.trancherLitige({ litigeId: l3.litige_id, decision: 'partager' });
  assert.equal(getSolde(w3), 10000);
  assert.equal(getSolde(c3), 40000); // 50000 - 20000 + 10000
});

test('publication refusée si WhatsApp non vérifié', () => {
  const client = makeUser('client', 50000, 0, 0);
  assert.throws(() => publier(client, 1000), (e) => e.code === 'WHATSAPP_NON_VERIFIE');
  assert.equal(getSolde(client), 50000);
});

test('compte suspendu : ne peut ni recharger, ni publier, ni retirer', async () => {
  const client = makeUser('client', 1000, 1);
  await assert.rejects(() => escrow.recharger({ clientId: client, montant: 5000 }), (e) => e.code === 'COMPTE_SUSPENDU');
  assert.throws(() => publier(client, 100), (e) => e.code === 'COMPTE_SUSPENDU');
  const worker = makeUser('travailleur', 5000, 1);
  await assert.rejects(() => escrow.demanderRetrait({ workerId: worker, montant: 2000 }), (e) => e.code === 'COMPTE_SUSPENDU');
});

test('recharge et retrait : plafond, minimum et cohérence du solde', async () => {
  const client = makeUser('client', 0);
  await escrow.recharger({ clientId: client, montant: 30000, moyen: 'especes' });
  assert.equal(getSolde(client), 30000);
  assert.equal(signedSum(client), getSolde(client));
  await assert.rejects(
    () => escrow.recharger({ clientId: client, montant: config.rechargeMax + 1, moyen: 'especes' }),
    (e) => e.code === 'MONTANT_TOO_HIGH'
  );

  const worker = makeUser('travailleur', 5000);
  await assert.rejects(
    () => escrow.demanderRetrait({ workerId: worker, montant: 500 }),
    (e) => e.code === 'MONTANT_TOO_LOW'
  );
  await escrow.demanderRetrait({ workerId: worker, montant: 2000, moyen: 'especes' });
  assert.equal(getSolde(worker), 3000);
  assert.equal(signedSum(worker), getSolde(worker));
});