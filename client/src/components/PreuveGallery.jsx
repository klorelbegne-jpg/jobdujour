import { useRef, useState, useEffect, useCallback } from 'react';
import { api, mediaUrl } from '../api';
import { resizeImage } from './PhotoUpload';
import Icon from './ui/Icon';

// Galerie des photos de preuve déposées pour une tâche (client, travailleur, admin).
export default function PreuveGallery({ tacheId, titre = 'Photos de preuve' }) {
  const [preuves, setPreuves] = useState([]);
  const [ouvert, setOuvert] = useState(null);

  const load = useCallback(async () => {
    try {
      setPreuves(await api(`/taches/${tacheId}/preuves`));
    } catch {
      setPreuves([]);
    }
  }, [tacheId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!preuves.length) return null;

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <Icon name="camera" size={16} className="text-emerald-600" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{titre}</h3>
        <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-600/20">
          {preuves.length} photo{preuves.length > 1 ? 's' : ''}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {preuves.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOuvert(p)}
            className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-inset ring-slate-200 dark:ring-ink-700"
          >
            <img
              src={mediaUrl(p.photo)}
              alt="Preuve de travail"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </button>
        ))}
      </div>
      {preuves[0]?.commentaire && (
        <p className="mt-2 rounded-lg bg-slate-50 dark:bg-ink-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          « {preuves[0].commentaire} » — {preuves[0].auteur_prenom} {preuves[0].auteur_nom}
        </p>
      )}

      {ouvert && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setOuvert(null)}
        >
          <figure className="max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <img
              src={mediaUrl(ouvert.photo)}
              alt="Preuve de travail"
              className="max-h-[80vh] w-auto rounded-2xl shadow-2xl"
            />
            <figcaption className="mt-3 text-center text-sm text-slate-300">
              {ouvert.auteur_prenom} {ouvert.auteur_nom} · {new Date(ouvert.date_creation).toLocaleString('fr-FR')}
            </figcaption>
          </figure>
          <button
            type="button"
            onClick={() => setOuvert(null)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 dark:bg-ink-800/10 text-white hover:bg-white/20 dark:hover:bg-ink-800/20"
            aria-label="Fermer"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
