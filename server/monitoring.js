// Monitoring optionnel : Sentry ne s'active que si SENTRY_DSN est défini.
// Import dynamique : le serveur démarre normalement même si le package
// @sentry/node n'est pas installé (npm install requis pour l'activer).
// Aucune donnée sensible n'est envoyée : pas de body, pas de headers,
// user_id uniquement (jamais de téléphone ni de mot de passe).

let sentry = null;

export async function initMonitoring(app) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return null;
  try {
    sentry = await import('@sentry/node');
    sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      // Erreurs uniquement — pas de traces/perf pour rester sur le plan gratuit.
      tracesSampleRate: 0,
      sendDefaultPii: false,
      beforeSend(event) {
        // Neutralise toute donnée potentiellement sensible dans la requête.
        if (event.request) {
          delete event.request.data;
          delete event.request.cookies;
          delete event.request.headers;
          if (event.request.query_string) event.request.query_string = '';
        }
        return event;
      },
    });
    if (app && sentry.setupExpressErrorHandler) {
      sentry.setupExpressErrorHandler(app);
    }
    console.log('  [monitoring] Sentry activé.');
    return sentry;
  } catch {
    console.warn('  [monitoring] SENTRY_DSN défini mais @sentry/node absent — npm install requis.');
    return null;
  }
}

// Capture manuelle d'une erreur avec le user_id (sans autres données).
export function captureError(err, userId = null) {
  if (!sentry) return;
  sentry.withScope((scope) => {
    if (userId) scope.setUser({ id: String(userId) });
    sentry.captureException(err);
  });
}
