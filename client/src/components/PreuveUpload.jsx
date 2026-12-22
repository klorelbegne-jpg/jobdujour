import { useRef, useState } from 'react';
import { api, mediaUrl } from '../api';
import { resizeImage } from './PhotoUpload';
import Icon from './ui/Icon';

const MAX_TOTAL = 6;

// Dépôt de photos de preuve par le travailleur retenu (max 6 par tâche).
// onChange reçoit le nombre de photos déposées.
export default function PreuveUpload({ tacheId, onChange }) {
  const inputRef = useRef(null);
  const [preuves, setPreuves] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [commentaire, setCommentaire] = useState('');

  const restant = MAX_TOTAL - preuves.length;

  const pick = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, restant);
    e.target.value = '';
    if (!files.length) return;
    setError('');
    setBusy(true);
    const nouvelles = [...preuves];
    try {
      for (const file of files) {
        const dataUrl = await resizeImage(file);
        const res = await api(`/taches/${tacheId}/preuves`, {
          method: 'POST',
          body: JSON.stringify({
            photos: [dataUrl],
            commentaire: commentaire || undefined,
          }),
        });
        nouvelles.push(...(res.preuves || []));
        setPreuves([...nouvelles]);
        onChange?.(nouvelles.length);
      }
    } catch (err) {
      setError(err.message);
      // Resynchronise avec le serveur.
      try {
        const list = await api(`/taches/${tacheId}/preuves`);
        setPreuves(list);
        onChange?.(list.length);
      } catch { /* ignore */ }
    } finally {
      setBusy(false);
    }
  };

  const retirer = async (p) => {
    setError('');
    try {
      await api(`/taches/${tacheId}/preuves/${p.id}`, { method: 'DELETE' });
      const reste = preuves.filter((x) => x.id !== p.id);
      setPreuves(reste);
      onChange?.(reste.length);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-500/10/60 p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:text-emerald-400">
          <Icon name="camera" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">Photos de preuve</p>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Photographiez le travail réalisé (avant/après si possible). Obligatoire pour
            déclarer la tâche terminée — le client les utilise pour vérifier.
          </p>
        </div>
      </div>

      {preuves.length > 0 && (
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {preuves.map((p) => (
            <div key={p.id} className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-inset ring-slate-200 dark:ring-ink-700">
              <img
                src={mediaUrl(p.photo)}
                alt="Preuve"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => retirer(p)}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                title="Retirer"
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {preuves.length < MAX_TOTAL && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={pick}
          />
          <input
            value={commentaire}
            onChange={(e) => setCommentaire(e.target.value)}
            maxLength={300}
            placeholder="Commentaire sur les photos (optionnel)"
            className="input mb-2 !py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy || restant <= 0}
            className="btn btn-secondary btn-sm w-full"
          >
            <Icon name="image" size={16} />
            {busy ? 'Envoi en cours…' : `Ajouter des photos (${restant} restante${restant > 1 ? 's' : ''})`}
          </button>
        </>
      )}
      {error && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
