import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api';
import { Avatar, Badge, Card, Icon, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';

// Profil public d'un travailleur : visible sans connexion.
// Données issues de GET /api/taches/travailleurs/:id/profil (aucun champ sensible).
export default function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [profil, setProfil] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api(`/taches/travailleurs/${id}/profil`)
      .then(setProfil)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Spinner label="Chargement du profil…" />;
  if (error || !profil) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <Card className="p-10">
          <Icon name="user" size={40} className="mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 dark:text-slate-300">{error || 'Profil introuvable.'}</p>
          <Link to="/" className="btn btn-secondary btn-md mt-5">Retour à l'accueil</Link>
        </Card>
      </div>
    );
  }

  const estSoimeme = user?.id === profil.id;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Card className="overflow-hidden">
        <div className="h-24 bg-gradient-brand" />
        <div className="px-6 pb-6">
          <div className="-mt-12 mb-4 flex items-end justify-between">
            <Avatar name={`${profil.prenom} ${profil.nom}`} src={profil.photo} size="xl" />
            {profil.is_verified ? (
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-sky-100 dark:bg-sky-500/20 px-3 py-1 text-xs font-bold text-sky-700 dark:text-sky-300">
                <Icon name="shield" size={14} /> Vérifié
              </span>
            ) : null}
          </div>

          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {profil.prenom} {profil.nom}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><Icon name="pin" size={14} /> {profil.quartier || profil.ville || 'Yaoundé'}</span>
            {profil.disponibilite ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Disponible
              </span>
            ) : (
              <span className="text-slate-400">Indisponible pour le moment</span>
            )}
          </p>

          {profil.bio && (
            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{profil.bio}</p>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            {profil.competences?.map((c) => (
              <Badge key={c} tone="blue">{c}</Badge>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5 text-center dark:border-ink-700">
            <div>
              <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {profil.note_moyenne != null ? `${profil.note_moyenne}/5` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Note moyenne</p>
            </div>
            <div>
              <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-slate-100">{profil.nb_avis}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Avis</p>
            </div>
            <div>
              <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-slate-100">{profil.nb_missions}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Missions réussies</p>
            </div>
          </div>

          {!estSoimeme && user?.role === 'client' && (
            <Link to="/client/poster" className="btn btn-accent mt-6 w-full sm:w-auto">
              <Icon name="tool" size={17} /> Confier une tâche
            </Link>
          )}
          {estSoimeme && (
            <Link to="/travailleur/profil" className="btn btn-secondary mt-6">
              Modifier mon profil
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
