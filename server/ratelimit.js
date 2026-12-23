// Rate limiting : Upstash Redis (sliding window) si UPSTASH_REDIS_REST_URL/TOKEN
// sont configurés, sinon repli en mémoire (mono-instance Vercel : suffisant pour
// un MVP, à mutualiser via Redis si le trafic grandit).
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const upstashPret = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);
const redis = upstashPret
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

// Cache des limiteurs Upstash par (préfixe, fenêtre, max).
const upstashLimiteurs = new Map();

function upstashLimiter(prefixe, fenetreSecondes, max) {
  const cle = `${prefixe}:${fenetreSecondes}:${max}`;
  if (!upstashLimiteurs.has(cle)) {
    upstashLimiteurs.set(
      cle,
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(max, `${fenetreSecondes} s`),
        prefix: `jdj:${prefixe}`,
      })
    );
  }
  return upstashLimiteurs.get(cle);
}

// Repli mémoire : Map<clé, timestamps[]> avec fenêtre glissante.
const memoire = new Map();
function memoireCheck(cle, fenetreMs, max) {
  const now = Date.now();
  const liste = (memoire.get(cle) || []).filter((t) => now - t < fenetreMs);
  if (liste.length >= max) {
    memoire.set(cle, liste);
    return false;
  }
  liste.push(now);
  memoire.set(cle, liste);
  if (memoire.size > 10000) {
    for (const [k, v] of memoire) {
      if (v.every((t) => now - t >= fenetreMs)) memoire.delete(k);
    }
  }
  return true;
}

/**
 * Middleware de rate limiting.
 * @param {object} opts
 * @param {string} opts.prefixe  ex. 'login', 'api'
 * @param {number} opts.fenetreMs fenêtre en ms
 * @param {number} opts.max       requêtes max par clé et par fenêtre
 * @param {(req) => string} opts.cle  fonction qui extrait la clé (IP, IP+téléphone…)
 * @param {string} opts.message   message d'erreur 429 en français
 */
export function rateLimit({ prefixe, fenetreMs, max, cle, message }) {
  const fenetreSecondes = Math.ceil(fenetreMs / 1000);
  const limiter = upstashPret ? upstashLimiter(prefixe, fenetreSecondes, max) : null;

  return async (req, res, next) => {
    const key = cle(req);
    try {
      if (limiter) {
        const { success } = await limiter.limit(key);
        if (!success) {
          return res.status(429).json({ error: message });
        }
        return next();
      }
      if (!memoireCheck(`${prefixe}:${key}`, fenetreMs, max)) {
        return res.status(429).json({ error: message });
      }
      next();
    } catch (err) {
      // Redis indisponible : ne pas bloquer l'app, repli mémoire.
      if (!memoireCheck(`${prefixe}:${key}`, fenetreMs, max)) {
        return res.status(429).json({ error: message });
      }
      next();
    }
  };
}
