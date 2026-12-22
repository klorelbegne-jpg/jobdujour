// Petit client HTTP pour l'API. Ajoute automatiquement le token JWT.
// En prod, VITE_API_URL pointe vers le backend (ex: https://jobdujour-api.onrender.com).
const API = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

export function getToken() {
  return localStorage.getItem('token');
}

// Les fichiers uploadés (/uploads/…) sont servis par l'API, pas par le frontend.
// En prod VITE_API_URL pointe vers le backend : on préfixe les chemins relatifs.
export function mediaUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path) || path.startsWith('data:')) return path;
  const base = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
  return base ? `${base}${path}` : path;
}

export async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API}${path}`, { ...options, headers });
  } catch {
    throw new Error(navigator.onLine ? 'Serveur injoignable' : 'Pas de connexion internet');
  }

  // Token expiré ou révoqué : on purge la session. Depuis une page protégée,
  // on renvoie vers la connexion (ProtectedRoute fera le reste à la navigation).
  if (res.status === 401 && token) {
    localStorage.removeItem('token');
    const protectedPaths = ['/client', '/travailleur', '/portefeuille', '/admin'];
    if (protectedPaths.some((p) => window.location.pathname.startsWith(p))) {
      window.location.assign('/connexion');
    }
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* réponse sans corps */
  }

  if (!res.ok) {
    const message = (data && data.error) || 'Erreur serveur';
    const err = new Error(message);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}
