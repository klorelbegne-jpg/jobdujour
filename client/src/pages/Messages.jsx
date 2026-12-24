import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Card, EmptyState, ErrorBanner, Icon, PageHeader, SkeletonList } from '../components/ui';

const STATUTS_ACTIFS = ['en_cours', 'a_valider', 'litige', 'terminee'];

// Liste des conversations : une entrée par mission avec un interlocuteur.
// Client → ses tâches avec travailleur assigné ; travailleur → ses candidatures acceptées.
export default function Messages() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError('');
      try {
        if (user?.role === 'client') {
          const taches = await api('/taches/client/mes-taches');
          setItems(
            (Array.isArray(taches) ? taches : [])
              .filter((t) => t.travailleur_id && STATUTS_ACTIFS.includes(t.statut))
              .map((t) => ({
                tache_id: t.id,
                titre: t.titre,
                statut: t.statut,
                nom: `${t.travailleur_prenom || ''} ${t.travailleur_nom || ''}`.trim() || 'Travailleur',
                photo: t.travailleur_photo,
              }))
          );
        } else {
          const cands = await api('/taches/travailleur/candidatures');
          setItems(
            (Array.isArray(cands) ? cands : [])
              .filter((c) => c.statut === 'acceptee' && STATUTS_ACTIFS.includes(c.statut_tache))
              .map((c) => ({
                tache_id: c.tache_id,
                titre: c.tache_titre,
                statut: c.statut_tache,
                nom: `${c.client_prenom || ''} ${c.client_nom || ''}`.trim() || 'Client',
                photo: null,
              }))
          );
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.role]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader kicker="Discussions" title="Messages" subtitle="Une conversation par mission" />
      <ErrorBanner>{error}</ErrorBanner>
      {loading ? (
        <SkeletonList count={4} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Icon name="message" size={26} />}
          title="Aucune conversation"
          description="Les discussions avec ton client ou ton travailleur apparaîtront ici une fois la mission commencée."
        />
      ) : (
        <div className="space-y-3">
          {items.map((m) => (
            <Link key={m.tache_id} to={`/conversation/${m.tache_id}`}>
              <Card className="flex items-center gap-3 p-4 transition-colors hover:border-brand-300">
                <Avatar name={m.nom} src={m.photo} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-slate-900 dark:text-slate-100">{m.nom}</p>
                  <p className="truncate text-sm text-slate-500 dark:text-slate-400">{m.titre}</p>
                </div>
                <Icon name="chevron-down" size={16} className="rotate-[-90deg] text-slate-300" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
