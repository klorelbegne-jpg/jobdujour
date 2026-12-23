// Tests IDOR (Phase 3) : l'utilisateur A ne doit jamais accéder ni modifier
// une ressource de l'utilisateur B. Chaque cas doit renvoyer 403 (ou masquer
// la donnée sensible), jamais les données de B.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';

const TMP = path.join(tmpdir(), `jdj-idor-${randomUUID()}.sqlite`);
process.env.DB_PATH = TMP;
process.env.COMMISSION_PCT = '10';
process.env.NODE_ENV = '';

const { default: db, initDb } = await import('../database.js');
const { app } = await import('../app.js');

await initDb();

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
  const tel = `6988${String(seq).padStart(6, '0')}`;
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
  return { id, tel, role };
}
async function token(user) {
  const jwt = (await import('jsonwebtoken')).default;
  const { JWT_SECRET } = await import('../middleware.js');
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
}
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/ASP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/ASP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

function req(method, pathname, body, tok) {
  return fetch(`${base}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// Scénario commun : client A publie, travailleur B postule, client A accepte.
// Client C est un tiers sans aucun lien.
async function scenario() {
  const clientA = await makeUser('client', 100000);
  const workerB = await makeUser('travailleur');
  const clientC = await makeUser('client', 100000);
  const tokA = await token(clientA);
  const tokB = await token(workerB);
  const tokC = await token(clientC);

  const r = await req('POST', '/api/taches', {
    titre: 'Tâche de A', categorie: 'Ménage', budget: 10000, photos: [PHOTO],
  }, tokA);
  assert.ok([200, 201].includes(r.status), `création tâche : ${r.status}`);
  const tache = await r.json();

  const rp = await req('POST', `/api/taches/${tache.id}/postuler`, {}, tokB);
  assert.ok([200, 201].includes(rp.status), `postuler : ${rp.status}`);
  const cand = await rp.json();

  return { clientA, workerB, clientC, tokA, tokB, tokC, tache, cand };
}

test('IDOR : GET /taches/:id — le téléphone du client est masqué pour un tiers', async () => {
  const { clientC, tokC, tache } = await scenario();
  const r = await req('GET', `/api/taches/${tache.id}`, null, tokC);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.client_tel, undefined, 'client_tel ne doit pas fuiter');
  // ... mais reste visible pour le client propriétaire.
  void clientC;
});

test('IDOR : GET /taches/:id — le client voit toujours son propre téléphone', async () => {
  const { tokA, tache, clientA } = await scenario();
  const r = await req('GET', `/api/taches/${tache.id}`, null, tokA);
  const j = await r.json();
  assert.ok(j.client_tel, 'le client doit voir son numéro');
  void clientA;
});

test('IDOR : POST /valider par le travailleur (pas le client) → 403', async () => {
  const { workerB, tokB, tache } = await scenario();
  const r = await req('POST', `/api/taches/${tache.id}/valider`, {}, tokB);
  assert.equal(r.status, 403);
});

test('IDOR : POST /annuler par un client tiers → 403', async () => {
  const { tokC, tache } = await scenario();
  const r = await req('POST', `/api/taches/${tache.id}/annuler`, { motif: 'test' }, tokC);
  assert.equal(r.status, 403);
});

test('IDOR : POST /candidatures/:id/decision par le travailleur → 403', async () => {
  const { tokB, cand } = await scenario();
  const r = await req('POST', `/api/taches/candidatures/${cand.id}/decision`, { accepter: true }, tokB);
  assert.equal(r.status, 403);
});

test('IDOR : GET /taches/:id/candidatures par le travailleur → aucune donnée', async () => {
  const { tokB, tache } = await scenario();
  const r = await req('GET', `/api/taches/${tache.id}/candidatures`, null, tokB);
  // La route filtre par client_id = req.user.id → liste vide ou 404, jamais les données.
  assert.ok([403, 404].includes(r.status) || (await r.json()).length === 0);
});

test('IDOR : GET /taches/:id/messages par un tiers → 403', async () => {
  const { tokC, tache } = await scenario();
  const r = await req('GET', `/api/taches/${tache.id}/messages`, null, tokC);
  assert.equal(r.status, 403);
});

test('IDOR : POST /taches/:id/preuves par un travailleur non retenu → 403', async () => {
  const { tokB, tache } = await scenario();
  // B a postulé mais n'est pas encore retenu → ne peut pas déposer de preuve.
  const r = await req('POST', `/api/taches/${tache.id}/preuves`, {
    photo: PHOTO, commentaire: 'preuve',
  }, tokB);
  assert.equal(r.status, 403);
});

test('IDOR : DELETE /preuves/:id d\'un autre utilisateur → 403', async () => {
  const { clientA, workerB, tokB, tache } = await scenario();
  void clientA;
  // Le client accepte B → B devient le travailleur retenu.
  const cand = await db.prepare('SELECT id FROM candidatures WHERE tache_id = ?').get(tache.id);
  await db.prepare("UPDATE candidatures SET statut = 'acceptee' WHERE id = ?").run(cand.id);
  await db.prepare('UPDATE taches SET travailleur_id = ?, statut = ? WHERE id = ?')
    .run(workerB.id, 'en_cours', tache.id);
  // B dépose une preuve.
  const info = await db.prepare(
    'INSERT INTO preuves (tache_id, utilisateur_id, photo) VALUES (?, ?, ?)'
  ).run(tache.id, workerB.id, PHOTO);
  const preuveId = Number(info.lastInsertRowid);
  // Un AUTRE travailleur tente de la supprimer.
  const workerC = await makeUser('travailleur');
  const tokC2 = await token(workerC);
  const r = await req('DELETE', `/api/taches/${tache.id}/preuves/${preuveId}`, null, tokC2);
  assert.equal(r.status, 403);
});

test('IDOR : sans token → 401 partout sur les routes protégées', async () => {
  const { tache } = await scenario();
  for (const [m, p] of [
    ['GET', `/api/taches/${tache.id}/messages`],
    ['POST', `/api/taches/${tache.id}/valider`],
    ['GET', '/api/portefeuille'],
  ]) {
    const r = await req(m, p, m === 'POST' ? {} : null, null);
    assert.equal(r.status, 401, `${m} ${p} sans auth doit être 401`);
  }
});
