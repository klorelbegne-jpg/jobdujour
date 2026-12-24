import { Link } from 'react-router-dom';
import Badge from './ui/Badge';
import Icon from './ui/Icon';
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

export default function TaskCard({ tache }) {
  const expiree = !!tache.date_tache && tache.date_tache < new Date().toISOString().slice(0, 10);
  return (
    <Link
      to={`/travailleur/taches/${tache.id}`}
      className={`card-hover group relative flex flex-col overflow-hidden ${expiree ? 'opacity-60' : ''}`}
    >
      <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-brand-500 via-orange-400 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Badge tone={categorieTone(tache.categorie)} dot>
            {tache.categorie}
          </Badge>
          <span className="flex items-center gap-2">
            {expiree && (
              <span className="rounded-full bg-slate-200 dark:bg-ink-600 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Expirée
              </span>
            )}
            <span className="font-mono text-sm font-bold text-orange-600 dark:text-orange-400">
              {Number(tache.budget).toLocaleString('fr-FR')}
              <span className="ml-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">FCFA</span>
            </span>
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
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-900/50 text-[11px] font-bold text-brand-700 dark:text-brand-300">
              {(tache.client_prenom || 'C')[0]}
            </span>
            {tache.client_prenom} {tache.client_nom}
          </span>
          <span className="flex items-center gap-1 font-medium text-brand-700 dark:text-brand-300 opacity-0 transition-opacity group-hover:opacity-100">
            Voir
            <Icon name="arrow-right" size={15} />
          </span>
        </div>
      </div>
    </Link>
  );
}