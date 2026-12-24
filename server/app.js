import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/auth.js';
import competencesRoutes from './routes/competences.js';
import tachesRoutes from './routes/taches.js';
import avisRoutes from './routes/avis.js';
import travailleurRoutes from './routes/travailleur.js';
import adminRoutes from './routes/admin.js';
import portefeuilleRoutes from './routes/portefeuille.js';
import positionRoutes from './routes/position.js';
import photoRoutes from './routes/photo.js';
import paiementWebhook, { webhookRouter as paiementWebhookRaw } from './routes/paiements.js';
import whatsappRoutes, { webhookRouter as whatsappWebhook } from './routes/whatsapp.js';
import messagesRoutes from './routes/messages.js';
import notificationsRoutes from './routes/notifications.js';
import reviewsRoutes from './routes/reviews.js';
import verificationRoutes, { adminRouter as verificationAdmin } from './routes/verification.js';
import preuvesRoutes from './routes/preuves.js';
import { rateLimit } from './ratelimit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const app = express();

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.error('  ⛔ JWT_SECRET est obligatoire en production.');
  process.exit(1);
}

// CORS : tous les origines par défaut (API publique + JWT en localStorage).
// Restreindre via CORS_ORIGIN="https://mondomaine.cm" en production.
const corsOrigin = process.env.CORS_ORIGIN || '*';
app.use(cors({ origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()) }));

// En-têtes de sécurité (pas de dépendance externe).
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  next();
});

// Le webhook Meta a besoin du corps brut pour valider la signature : on le monte
// avant express.json avec un parser raw dédié.
app.use('/api/whatsapp/webhook', express.raw({ type: '*/*' }), whatsappWebhook);
// Webhook paiements (signature provider) : corps brut également.
app.use('/api/paiements/webhook', express.raw({ type: '*/*' }), paiementWebhookRaw);

app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'job-du-jour' }));

// Derrière Vercel, req.ip = proxy interne : on lit le vrai client via X-Forwarded-For.
const ipClient = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip;
app.set('trust proxy', true);

// Rate limiting global : 60 requêtes / minute / IP sur toute l'API.
app.use(
  '/api',
  rateLimit({
    prefixe: 'api',
    fenetreMs: 60 * 1000,
    max: 60,
    cle: ipClient,
    message: 'Trop de requêtes. Réessaie dans une minute.',
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/competences', competencesRoutes);
app.use('/api/taches', tachesRoutes);
app.use('/api/avis', avisRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/travailleur', travailleurRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/verifications', verificationAdmin);
app.use('/api/portefeuille', portefeuilleRoutes);
app.use('/api/position', positionRoutes);
app.use('/api/photo', photoRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/taches', messagesRoutes);
app.use('/api/taches', preuvesRoutes);

// 404 JSON pour toute route /api inconnue (toutes méthodes).
app.use('/api', (req, res) => res.status(404).json({ error: 'Route API introuvable' }));

// Gestionnaire d'erreurs final : JSON propre, jamais de stack trace.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    return res.status(400).json({ error: 'Requête invalide' });
  }
  console.error('  [api] erreur non gérée :', err);
  // Remonte l'erreur à Sentry si configuré (user_id uniquement, rien de sensible).
  import('./monitoring.js').then((m) => m.captureError(err, req.user?.id)).catch(() => {});
  res.status(500).json({ error: 'Erreur interne du serveur' });
});

// Sert le build de production (client/dist) s'il existe — en serverless Vercel
// il n'y a pas de dist ici : le frontend est déployé séparément par Vercel.
const clientDist = path.join(__dirname, '..', 'client', 'dist');
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.disable('x-powered-by');

// Monitoring Sentry optionnel (SENTRY_DSN) — handler d'erreurs en dernier.
import('./monitoring.js').then((m) => m.initMonitoring(app)).catch(() => {});

export default app;
