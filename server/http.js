// Helpers pour transformer les erreurs métier (EscrowError, WhatsappError…)
// en réponses HTTP propres. Les erreurs sans `status` explicite (bug, SQLite…)
// sont masquées derrière une 500 générique pour ne pas fuiter d'internes.

function repondre(res, err) {
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  console.error('  [api] erreur interne :', err);
  return res.status(500).json({ error: 'Erreur interne du serveur' });
}

export function handle(res, fn) {
  try {
    res.json(fn());
  } catch (err) {
    repondre(res, err);
  }
}

export async function handleAsync(res, fn) {
  try {
    res.json(await fn());
  } catch (err) {
    repondre(res, err);
  }
}
