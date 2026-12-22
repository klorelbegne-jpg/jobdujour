import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { Badge, Card, EmptyState, ErrorBanner, PageHeader, Icon, SkeletonList } from '../../components/ui';
import { formatFCFA, PAIEMENT, STATUT_TACHE } from '../../format';

const tone = {
  en_attente: 'orange',
  acceptee: 'green',
  refusee: 'red',
};
const label = {
  en_attente: 'En attente',
  acceptee: 'Acceptée',
  refusee: 'Refusée',
};

const tacheTone = {
  en_attente: 'slate',
  en_cours: 'blue',
  a_valider: 'violet',
  terminee: 'green',
  annulee: 'slate',
  litige: 'red',
};

export default function MyApplications() {
  const [cands, setCands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/taches/travailleur/candidatures')
      .then(setCands)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <PageHeader
        kicker="Espace travailleur"
        title="Mes candidatures"
        description="Suis le statut de tes candidatures en temps réel."
      />

      <ErrorBanner>{error}</ErrorBanner>

      {loading ? (
        <SkeletonList count={3} />
      ) : cands.length === 0 ? (
        <EmptyState
          icon={<Icon name="send" size={26} />}
          title="Aucune candidature"
          description="Postule à une tâche du jour pour commencer."
          action={
            <Link to="/travailleur/taches" className="btn btn-accent btn-md">
              Voir les tâches
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {cands.map((c) => (
            <Card key={c.id} className="p-5 transition-shadow hover:shadow-lift">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <Link
                    to={`/travailleur/taches/${c.tache_id}`}
                    className="block truncate font-bold text-slate-900 dark:text-slate-100 transition-colors hover:text-brand-800 dark:hover:text-brand-300"
                  >
                    {c.titre}
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
                    <Icon name="pin" size={14} className="text-slate-400 dark:text-slate-500" /> {c.quartier}
                    <span className="text-slate-300">·</span>
                    <Icon name="calendar" size={14} className="text-slate-400 dark:text-slate-500" /> {c.date_tache}
                    <span className="text-slate-300">·</span>
                    <Icon name="user" size={14} className="text-slate-400 dark:text-slate-500" /> {c.client_prenom}{' '}
                    {c.client_nom}
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-orange-600 dark:text-orange-400">
                    {formatFCFA(c.budget)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <Badge tone={tone[c.statut]} dot>
                    {label[c.statut]}
                  </Badge>
                  {c.statut === 'acceptee' && c.statut_tache && (
                    <Badge tone={tacheTone[c.statut_tache] || 'slate'}>
                      {STATUT_TACHE[c.statut_tache] || c.statut_tache}
                    </Badge>
                  )}
                  {c.statut_paiement && c.statut_paiement !== 'aucun' && (
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {PAIEMENT[c.statut_paiement]?.label}
                    </span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}