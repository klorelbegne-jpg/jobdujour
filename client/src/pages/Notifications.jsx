import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { PageHeader, Spinner, Icon } from '../components/ui';

const TYPE_META = {
  nouvelle_tache: { icon: 'briefcase', cls: 'bg-brand-50 dark:bg-brand-900/50 text-primary dark:text-brand-300' },
  candidature_recue: { icon: 'users', cls: 'bg-brand-50 dark:bg-brand-900/50 text-primary dark:text-brand-300' },
  candidature_acceptee: { icon: 'check', cls: 'bg-green-50 dark:bg-green-500/10 text-green-600 dark:text-green-400' },
  candidature_refusee: { icon: 'x', cls: 'bg-slate-100 dark:bg-ink-700 text-slate-500 dark:text-slate-400' },
  fin_declaree: { icon: 'clipboard', cls: 'bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400' },
  paiement_recu: { icon: 'banknote', cls: 'bg-green-50 dark:bg-green-500/10 text-green-600 dark:text-green-400' },
  tache_annulee: { icon: 'alert', cls: 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400' },
  litige_ouvert: { icon: 'alert', cls: 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400' },
  litige_tranche: { icon: 'shield', cls: 'bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400' },
  message: { icon: 'message', cls: 'bg-brand-50 dark:bg-brand-900/50 text-primary dark:text-brand-300' },
};
const DEFAUT = { icon: 'bell', cls: 'bg-slate-100 dark:bg-ink-700 text-slate-500 dark:text-slate-400' };

function formatDate(s) {
  try {
    return new Date(s.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return s;
  }
}

export default function Notifications() {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  const charger = useCallback(async () => {
    try {
      const data = await api('/notifications');
      setItems(data.notifications || []);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    charger();
    const t = setInterval(charger, 60_000);
    return () => clearInterval(t);
  }, [charger]);

  const ouvrir = async (n) => {
    if (!n.lue) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, lue: 1 } : x)));
      api(`/notifications/${n.id}/lire`, { method: 'POST' }).catch(() => {});
    }
    if (n.lien) navigate(n.lien);
  };

  const toutLire = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, lue: 1 })));
    try {
      await api('/notifications/lire-tout', { method: 'POST' });
    } catch {
      /* silencieux */
    }
  };

  if (items === null) return <Spinner />;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <PageHeader
        kicker="Centre"
        title="Notifications"
        description="Les alertes de tes missions et de ton portefeuille."
        action={
          items.some((n) => !n.lue) ? (
            <button onClick={toutLire} className="btn-ghost text-sm">
              Tout marquer comme lu
            </button>
          ) : null
        }
      />

      {error && <p className="mb-4 rounded-xl bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {items.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          <span className="material-symbols-outlined mb-2 block text-4xl text-slate-300 dark:text-slate-600">notifications_off</span>
          Aucune notification pour le moment.
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => {
            const meta = TYPE_META[n.type] || DEFAUT;
            return (
              <li key={n.id}>
                <button
                  onClick={() => ouvrir(n)}
                  className={`card flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-surface-container-low ${
                    !n.lue ? 'ring-2 ring-inset ring-primary/30' : ''
                  }`}
                >
                  <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${meta.cls}`}>
                    <Icon name={meta.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${!n.lue ? 'font-bold text-on-surface dark:text-slate-100' : 'font-semibold text-on-surface dark:text-slate-200'}`}>
                      {n.titre}
                    </span>
                    {n.message && (
                      <span className="mt-0.5 block truncate text-sm text-on-surface-variant dark:text-slate-400">
                        {n.message}
                      </span>
                    )}
                    <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">{formatDate(n.date_creation)}</span>
                  </span>
                  {!n.lue && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-secondary" aria-label="Non lue" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
