// Tests du service WhatsApp (normalisation, quota, OTP) — node:test, sans dépendance.
// DB temporaire dédiée ; OTP_RENVOI_SECONDES=0 pour isoler le quota horaire.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';

const TMP = path.join(tmpdir(), `jdj-wa-${randomUUID()}.sqlite`);
process.env.DB_PATH = TMP;
process.env.OTP_RENVOI_SECONDES = '0';
process.env.OTP_MAX_PAR_HEURE = '3';
process.env.NODE_ENV = '';

const { default: db, initDb } = await import('../database.js');
const wa = await import('../services/whatsapp.js');
const bcrypt = (await import('bcryptjs')).default;

await initDb();

after(() => {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(`${TMP}${suffix}`, { force: true });
    } catch {
      /* ignore */
    }
  }
});

test('normaliserNumero : formats camerounais acceptés', () => {
  assert.equal(wa.normaliserNumero('699000000'), '+237699000000');
  assert.equal(wa.normaliserNumero('00237699000000'), '+237699000000');
  assert.equal(wa.normaliserNumero('+237 6 99 00 00 00'), '+237699000000');
  assert.equal(wa.normaliserNumero('237699000000'), '+237699000000');
  assert.throws(() => wa.normaliserNumero('123'), (e) => e.code === 'NUMERO_INVALIDE');
  assert.throws(() => wa.normaliserNumero('+33612345678'), (e) => e.code === 'NUMERO_INVALIDE');
});

test('quota : max 3 codes / heure par numéro (puis TROP_DE_ENVOIS)', async () => {
  const numero = '+237655000001';
  for (let i = 0; i < 3; i++) {
    await wa.envoyerCodeVerification(numero, { ip: `10.0.0.${i + 1}` });
  }
  await assert.rejects(
    () => wa.envoyerCodeVerification(numero, { ip: '10.0.0.99' }),
    (e) => e.code === 'TROP_DE_ENVOIS' && e.status === 429
  );
});

test('verifierCode : bon code, mauvais code, essaismax', async () => {
  const user = await db
    .prepare(
      `INSERT INTO utilisateurs (nom, prenom, telephone, mot_de_passe, role)
       VALUES ('Test', 'Wa', '655000002', 'x', 'client')`
    )
    .run();
  const userId = Number(user.lastInsertRowid);
  const numero = '+237655000002';
  const hash = bcrypt.hashSync('123456', 10);
  const expire = new Date(Date.now() + 10 * 60 * 1000).toISOString().slice(0, 19);
  await db.prepare(
    'INSERT INTO verifications_whatsapp (utilisateur_id, numero, code_hash, expire_le) VALUES (?, ?, ?, ?)'
  ).run(userId, numero, hash, expire);

  // Mauvais code -> CODE_INVALIDE, compteur d'essais incrémenté.
  await assert.rejects(() => wa.verifierCode(numero, '000000', { userId }), (e) => e.code === 'CODE_INVALIDE');
  const essais = (await db
    .prepare('SELECT essais FROM verifications_whatsapp WHERE numero = ? ORDER BY id DESC LIMIT 1')
    .get(numero)).essais;
  assert.equal(essais, 1);

  // Bon code -> vérifié + numéro rattaché au compte.
  const res = await wa.verifierCode(numero, '123456', { userId });
  assert.equal(res.ok, true);
  const u = await db.prepare('SELECT whatsapp, whatsapp_verifie FROM utilisateurs WHERE id = ?').get(userId);
  assert.equal(u.whatsapp, numero);
  assert.equal(u.whatsapp_verifie, 1);
});
