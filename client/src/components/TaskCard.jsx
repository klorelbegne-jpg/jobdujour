import { useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from './ui/Badge';
import Icon from './ui/Icon';
import Button from './ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';
import { api } from '../api';
import { formatDistance } from '../geo';

const categorieTone = (cat) => {
  const map = {
    Ménage: 'green',
    Plomberie: 'blue',
    Électricité: 'orange',
    Jardinage: 'green',
    Maçonnerie: 'slate',
    Livraison: 'violet',
    Informatique: 'blue',
    Couture: 'orange',
    Mécanique: 'slate',
    'Baby-sitting': 'red',
  };
  return map[cat] || 'slate';
};

const AUJOURD_HUI = () => new Date().toISOString().slice(0, 10);

export default function TaskCard({ tache }) {
  const { user } = useAuth();
  const toast = useToast();
  const [applied, setApplied] = useState(!!tache.deja_postule);
  const [busy, setBusy] = useState(false);

  const expiree = !!tache.date_tache && tache.date_tache < AUJOURD_HUI();
  const urgente = tache.date_tache === AUJOURD_HUI();
  const postulerDirect =
    user?.role === 'travailleur' &&
    tache.statut === 'en_attente' &&
    !expiree &&
    !applied;

  const postuler = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    try {
      await api(`/taches/${tache.id}/postuler`, { method: 'POST' });
      setApplied(true);
      toast('Candidature envoyée !');
    } catch (err) {
      toast(err.message || 'Candidature impossible.', 'erreur');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`card-hover group relative flex flex-col overflow-hidden ${expiree ? 'opacity-60' : ''}`}>
      <Link to={`/travailleur/taches/${tache.id}`} className="absolute inset-0 z-0" aria-label={tache.titre} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-brand-500 via-orange-400 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Badge tone={categorieTone(tache.categorie)} dot>
              {tache.categorie}
            </Badge>
            {urgente && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-500/20 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-400">
                <Icon name="zap" size={11} /> Urgent
              </span>
            )}
            {expiree && (
              <span className="rounded-full bg-slate-200 dark:bg-ink-600 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Expirée
              </span>
            )}
          </span>
          <span className="font-mono text-sm font-bold text-orange-600 dark:text-orange-400">
            {Number(tache.budget).toLocaleString('fr-FR')}
            <span className="ml-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">FCFA</span>
          </span>
        </div>

        <h3 className="line-clamp-2 text-base font-bold leading-snug text-slate-900 dark:text-slate-100 transition-colors group-hover:text-brand-800 dark:group-hover:text-brand-300">
          {tache.titre}
        </h3>

        <div className="mt-3 space-y-1 text-sm text-slate-500 dark:text-slate-400">
          <p className="flex items-center gap-1.5">
            <Icon name="pin" size={15} className="text-slate-400 dark:text-slate-500" />
            {tache.quartier || 'Yaoundé'}
            {tache.distance_km != null && (
              <span className="ml-1 rounded-full bg-brand-50 dark:bg-brand-900/50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                {formatDistance(tache.distance_km)}
              </span>
            )}
          </p>
          <p className="flex items-center gap-1.5">
            <Icon name="calendar" size={15} className="text-slate-400 dark:text-slate-500" />
            {tache.date_tache || '—'}
            <span className="text-slate-300">·</span>
            <Icon name="clock" size={15} className="text-slate-400 dark:text-slate-500" />
            {tache.heure || '—'}
          </p>
          {!!tache.nb_candidatures && (
            <p className="flex items-center gap-1.5 text-xs">
              <Icon name="users" size={14} className="text-slate-400 dark:text-slate-500" />
              {tache.nb_candidatures} candidature{tache.nb_candidatures > 1 ? 's' : ''}
            </p>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
          <span className="pointer-events-none flex min-w-0 items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-900/50 text-[11px] font-bold text-brand-700 dark:text-brand-300">
              {(tache.client_prenom || 'C')[0]}
            </span>
            <span className="truncate">
              {tache.client_prenom} {tache.client_nom}
            </span>
          </span>
          {postulerDirect ? (
            <Button
              size="sm"
              variant="accent"
              loading={busy}
              className="pointer-events-auto relative z-20 shrink-0"
              onClick={postuler}
            >
              <Icon name="send" size={14} /> Postuler
            </Button>
          ) : applied ? (
            <span className="pointer-events-none flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Icon name="check-circle" size={14} /> Candidature envoyée
            </span>
          ) : (
            <span className="pointer-events-none flex items-center gap-1 font-medium text-brand-700 dark:text-brand-300 opacity-0 transition-opacity group-hover:opacity-100">
              Voir
              <Icon name="arrow-right" size={15} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
