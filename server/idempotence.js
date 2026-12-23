// Idempotency-Key : liée à (user_id, route, empreinte du corps).
// - même clé + même corps + terminé → rejoue la réponse initiale (200)
// - même clé + corps différent → 422
// - même clé encore en cours → 409
// - sans header → aucun effet (compatibilité clients actuels)
// La ligne est insérée AVANT le handler et soldée après ; en cas d'erreur
// du handler elle passe à 'echoue' (un retry avec la même clé est possible).
import crypto from 'node:crypto';
import db from './database.js';

const empreinte = (userId, route, body) =>
  crypto.createHash('sha256').update(`${userId}|${route}|${JSON.stringify(body ?? {})}`).digest('hex');

export function empreinteCle(userId, route, body) {
  return crypto.createHash('sha256').update(`${userId}|${route}|${JSON.stringify(body ?? {})}`).digest('hex');
}

/**
 * Enregistre clé + réponse dans la transaction courante (db.prepare est routé
 * vers tx() quand on est dedans). UNIQUE(user_id,route,cle) : un doublon lève
 * WalletError-like → rollback de toute la transaction.
 * À appeler en FIN de tx, APRÈS les effets wallet.
 */
export async function solderIdempotence(idem, reponse) {
  if (!idem?.cle) return;
  try {
    await db
      .prepare(
        `INSERT INTO idempotency_keys (user_id, route, cle, empreinte, statut, response_status, response_body)
         VALUES (?, ?, ?, ?, 'termine', 200, ?)`
      )
      .run(idem.userId, idem.route, idem.cle, idem.empreinte, JSON.stringify(reponse));
  } catch (err) {
    if (String(err?.message || err).includes('UNIQUE')) {
      const e = new Error('Requête identique déjà traitée ou en cours.');
      e.code = 'IDEMPOTENCE_CONFLIT';
      e.status = 409;
      throw e;
    }
    throw err;
  }
}

/**
 * Middleware « lecture » pour les routes critiques : vérifie la clé existante
 * (replay 200 / 422 corps différent / 409 en cours) puis pose req.idem pour
 * que le handler l'insère dans SA transaction avec l'effet wallet.
 */
export function idempotenceTransactionnelle(nomRoute) {
  return async (req, res, next) => {
    const cle = req.get('Idempotency-Key');
    if (!cle || typeof cle !== 'string' || cle.length > 128 || !req.user?.id) return next();
    const fp = empreinteCle(req.user.id, nomRoute, req.body);
    const existant = await db
      .prepare('SELECT * FROM idempotency_keys WHERE user_id = ? AND route = ? AND cle = ?')
      .get(req.user.id, nomRoute, cle);
    if (existant) {
      if (existant.empreinte !== fp) {
        return res.status(422).json({ error: 'Idempotency-Key réutilisée avec un corps différent.' });
      }
      if (existant.statut === 'en_cours') {
        return res.status(409).json({ error: 'Requête identique encore en cours.' });
      }
      if (existant.statut === 'termine') {
        return res.status(existant.response_status || 200).json(JSON.parse(existant.response_body || '{}'));
      }
      await db.prepare('DELETE FROM idempotency_keys WHERE id = ?').run(existant.id);
    }
    req.idem = { route: nomRoute, cle, empreinte: fp, userId: req.user.id };
    next();
  };
}

export function idempotent(nomRoute) {
  return async (req, res, next) => {
    const cle = req.get('Idempotency-Key');
    if (!cle || typeof cle !== 'string' || cle.length > 128) return next();
    if (!req.user?.id) return next(); // l'auth requis place req.user avant ce middleware

    const fp = empreinte(req.user.id, nomRoute, req.body);
    const existant = await db
      .prepare('SELECT * FROM idempotency_keys WHERE user_id = ? AND route = ? AND cle = ?')
      .get(req.user.id, nomRoute, cle);

    if (existant) {
      if (existant.empreinte !== fp) {
        return res.status(422).json({ error: 'Idempotency-Key réutilisée avec un corps différent.' });
      }
      if (existant.statut === 'en_cours') {
        return res.status(409).json({ error: 'Requête identique encore en cours.' });
      }
      if (existant.statut === 'termine') {
        return res
          .status(existant.response_status || 200)
          .json(JSON.parse(existant.response_body || '{}'));
      }
      // 'echoue' → on laisse passer (retry autorisé)
      await db.prepare('DELETE FROM idempotency_keys WHERE id = ?').run(existant.id);
    }

    try {
      await db
        .prepare(
          `INSERT INTO idempotency_keys (user_id, route, cle, empreinte, statut)
           VALUES (?, ?, ?, ?, 'en_cours')`
        )
        .run(req.user.id, nomRoute, cle, fp);
    } catch (err) {
      if (String(err?.message || err).includes('UNIQUE')) {
        return res.status(409).json({ error: 'Requête identique encore en cours.' });
      }
      throw err;
    }

    // Capture la réponse pour la rejouer en cas de retry.
    const jsonOrigine = res.json.bind(res);
    let corpsCapture = null;
    res.json = (body) => {
      corpsCapture = body;
      return jsonOrigine(body);
    };
    res.on('finish', () => {
      const statut = res.statusCode >= 400 ? 'echoue' : 'termine';
      db.prepare(
        `UPDATE idempotency_keys SET statut = ?, response_status = ?, response_body = ?
         WHERE user_id = ? AND route = ? AND cle = ?`
      )
        .run(statut, res.statusCode, corpsCapture ? JSON.stringify(corpsCapture) : null, req.user.id, nomRoute, cle)
        .catch(() => {});
    });
    next();
  };
}
