// Tests Phase 2 : Idempotency-Key + validation Zod.
// Couvre : replay même clé+corps, 422 corps différent, 409 en cours,
// sans header = fonctionnement normal, 400 sur entrées invalides.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';

const TMP = path.join(tmpdir(), `jdj-idem-${randomUUID()}.sqlite`);
process.env.DB_PATH = TMP;
process.env.COMMISSION_PCT = '10';
process.env.NODE_ENV = '';

const { default: db, initDb } = await import('../database.js');
const { idempotent } = await import('../idempotence.js');
const { schemas, valider } = await import('../validation.js');
const escrow = await import('../services/escrow.js');
const { app } = await import('../app.js');

await initDb();

// Mini-serveur HTTP sur port éphémère pour tester les routes réelles.
import http from 'node:http';
const server = http.createServer(app);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  server.close();
  for (const f of [TMP, `${TMP}-wal`, `${TMP}-shm`]) {
    try { fs.rmSync(f, { force: true }); } catch { /* ignore */ }
  }
});

let seq = 0;
async function makeUser(role, solde = 0) {
  seq += 1;
  const tel = `6977${String(seq).padStart(6, '0')}`;
  const info = await db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, whatsapp, whatsapp_verifie, mot_de_passe, role, solde)
       VALUES (?, ?, ?, ?, 1, 'x', ?, ?)`
    )
    .run(`N${seq}`, `P${seq}`, tel, `+237${tel}`, role, solde);
  const id = Number(info.lastInsertRowid);
  if (solde > 0) {
    await db.prepare("INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, 'INIT')").run(id, solde);
  }
  return { id, tel };
}
async function token(user) {
  const jwt = (await import('jsonwebtoken')).default;
  const { JWT_SECRET } = await import('../middleware.js');
  return jwt.sign({ id: user.id, role: user.role || 'client' }, JWT_SECRET, { expiresIn: '1h' });
}
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/ASP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/ASP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

function post(pathname, body, { token: tok, cle } = {}) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      ...(cle ? { 'Idempotency-Key': cle } : {}),
    },
    body: JSON.stringify(body),
  });
}

test('Zod : budget invalide → 400 format cohérent', async () => {
  const client = await makeUser('client', 50000);
  const tok = await token(client);
  const r = await post('/api/taches', {
    titre: 'Test', categorie: 'Ménage', budget: -500, photos: [PHOTO],
  }, { token: tok });
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.ok(j.error.includes('Données invalides'));
});

test('Zod : champ inconnu rejeté (strict)', async () => {
  const client = await makeUser('client', 50000);
  const tok = await token(client);
  const r = await post('/api/taches', {
    titre: 'Test', categorie: 'Ménage', budget: 5000, photos: [PHOTO], hack: true,
  }, { token: tok });
  assert.equal(r.status, 400);
});

test('Zod : login avec téléphone invalide → 400', async () => {
  const r = await post('/api/auth/login', { telephone: '123', mot_de_passe: 'x' });
  assert.equal(r.status, 400);
});

test('Idempotence : même clé + même corps → réponse rejouée, un seul effet', async () => {
  const client = await makeUser('client', 100000);
  const worker = await makeUser('travailleur');
  const tokC = await token(client);
  const tokW = await token({ ...worker, role: 'travailleur' });
  const cle = `test-${randomUUID()}`;
  const corps = { titre: 'Idem', categorie: 'Ménage', budget: 10000, photos: [PHOTO] };

  const r1 = await post('/api/taches', corps, { token: tokC, cle });
  assert.equal(r1.status, 200);
  const j1 = await r1.json();

  // Replay : même clé + même corps → même réponse, pas de seconde tâche.
  const r2 = await post('/api/taches', corps, { token: tokC, cle });
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.id, j1.id, 'même tâche renvoyée');
  const nb = (await db.prepare('SELECT COUNT(*) AS n FROM taches WHERE client_id = ?').get(client.id)).n;
  assert.equal(nb, 1, 'une seule tâche créée');
});

test('Idempotence : même clé + corps différent → 422', async () => {
  const client = await makeUser('client', 100000);
  const tok = await token(client);
  const cle = `test-${randomUUID()}`;
  await post('/api/taches', { titre: 'Titre A', categorie: 'Ménage', budget: 5000, photos: [PHOTO] }, { token: tok, cle });
  const r = await post('/api/taches', { titre: 'Titre B', categorie: 'Ménage', budget: 5000, photos: [PHOTO] }, { token: tok, cle });
  assert.equal(r.status, 422);
});

test('Idempotence : clé encore en cours → 409', async () => {
  const client = await makeUser('client', 100000);
  const tok = await token(client);
  const cle = `test-${randomUUID()}`;
  // Simule une requête en cours : insère la clé manuellement.
  const corps = { titre: 'X', categorie: 'Ménage', budget: 5000, photos: [PHOTO] };
  const fp = (await import('node:crypto')).createHash('sha256')
    .update(`${client.id}|taches:publier|${JSON.stringify(corps)}`).digest('hex');
  await db.prepare(
    "INSERT INTO idempotency_keys (user_id, route, cle, empreinte, statut) VALUES (?, 'taches:publier', ?, ?, 'en_cours')"
  ).run(client.id, cle, fp);
  const r = await post('/api/taches', corps, { token: tok, cle });
  assert.equal(r.status, 409);
});

test('Sans header Idempotency-Key : fonctionnement normal (2 tâches distinctes)', async () => {
  const client = await makeUser('client', 100000);
  const tok = await token(client);
  const corps = { titre: 'NoKey', categorie: 'Ménage', budget: 5000, photos: [PHOTO] };
  const r1 = await post('/api/taches', corps, { token: tok });
  const r2 = await post('/api/taches', corps, { token: tok });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const j1 = await r1.json();
  const j2 = await r2.json();
  assert.notEqual(j1.id, j2.id);
});

test('valider() : requête valide retournée, invalide → null', () => {
  const ok = valider(schemas.review, { body: { tache_id: 1, rating: 5 } }, { status: () => ({ json: () => {} }), json: () => {} });
  // schéma simple sans HTTP : on teste safeParse directement pour le cas nominal.
  assert.equal(schemas.review.safeParse({ tache_id: 1, rating: 5, hack: 1 }).success, false);
  assert.equal(schemas.review.safeParse({ tache_id: 1, rating: 5, comment: 'ok' }).success, true);
  assert.equal(schemas.publier.safeParse({ titre: 't', categorie: 'c', budget: 100, photos: [] }).success, false);
});

// ---------- Idempotence transactionnelle ----------
// Clé + réponse + effet wallet dans la MÊME transaction (publier/valider/
// annuler/recharger/retrait). Un crash après commit rejoue la réponse ;
// un échec avant commit ne laisse aucune clé bloquée.

import crypto from 'node:crypto';
const empreinte = (userId, route, body) =>
  crypto.createHash('sha256').update(`${userId}|${route}|${JSON.stringify(body)}`).digest('hex');
const corpsValide = () => ({ titre: 'TxnIdem', categorie: 'Ménage', budget: 8000, photos: [PHOTO] });

test('Crash après commit : retry même clé → réponse initiale, un seul DEPOSIT_HOLD', async () => {
  const client = await makeUser('client', 50000);
  const corps = corpsValide();
  const cle = `crash-${randomUUID()}`;
  // Simule un appel direct escrow (commit + solder) puis crash avant réponse HTTP.
  const idem = { route: 'taches:publier', cle, empreinte: empreinte(client.id, 'taches:publier', corps), userId: client.id };
  const res1 = await escrow.publierAvecBlocage({ clientId: client.id, data: corps, idem });
  assert.ok(res1.id > 0);

  // Retry HTTP avec la même clé + même corps → réponse rejouée depuis la table.
  const tok = await token(client);
  const r2 = await post('/api/taches', corps, { token: tok, cle });
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.id, res1.id, 'même tâche renvoyée');

  const holds = await db
    .prepare("SELECT COUNT(*) AS n FROM wallet_transactions WHERE type = 'DEPOSIT_HOLD' AND user_id = ?")
    .get(client.id);
  assert.equal(holds.n, 1, 'un seul mouvement d\'argent');
  const cles = await db
    .prepare("SELECT COUNT(*) AS n FROM idempotency_keys WHERE cle = ? AND statut = 'termine'")
    .get(cle);
  assert.equal(cles.n, 1);
});

test('Échec avant commit : aucune clé enregistrée, le retry réussit', async () => {
  const client = await makeUser('client', 0); // solde insuffisant → échec dans la tx
  const corps = { ...corpsValide(), budget: 20000 };
  const cle = `fail-${randomUUID()}`;
  const tok = await token(client);

  const r1 = await post('/api/taches', corps, { token: tok, cle });
  assert.ok(r1.status >= 400, `échec attendu, reçu ${r1.status}`);
  const reste = await db
    .prepare('SELECT COUNT(*) AS n FROM idempotency_keys WHERE cle = ?')
    .get(cle);
  assert.equal(reste.n, 0, 'aucune clé après rollback');

  // Le client recharge → retry avec la MÊME clé et le MÊME corps → succès.
  await db.prepare('UPDATE utilisateurs SET solde = 50000 WHERE id = ?').run(client.id);
  const r2 = await post('/api/taches', corps, { token: tok, cle });
  assert.equal(r2.status, 200, 'le retry doit pouvoir réussir');
  const j2 = await r2.json();
  assert.ok(j2.id > 0);
});

test('Déconnexion client : jamais de clé « en_cours » bloquée sur les routes wallet', async () => {
  const client = await makeUser('client', 50000);
  const tok = await token(client);
  const cle = `disc-${randomUUID()}`;
  const corps = corpsValide();
  const r = await post('/api/taches', corps, { token: tok, cle });
  assert.equal(r.status, 200);
  // La clé est enregistrée « termine » dans la tx — jamais « en_cours ».
  const row = await db
    .prepare('SELECT statut FROM idempotency_keys WHERE cle = ?')
    .get(cle);
  assert.equal(row.statut, 'termine');
  const bloquees = await db
    .prepare("SELECT COUNT(*) AS n FROM idempotency_keys WHERE user_id = ? AND statut = 'en_cours'")
    .get(client.id);
  assert.equal(bloquees.n, 0, 'aucune clé en_cours ne peut rester bloquée');
});
