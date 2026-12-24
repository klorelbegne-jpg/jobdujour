import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Icon, Button } from '../components/ui';
import Avatar from '../components/ui/Avatar';
import { resizeImage } from '../components/PhotoUpload';

// Page /profil : statut de vérification + soumission d'un justificatif (photo).
export default function Profil() {
  const { user, refreshUser } = useAuth();
  const [statut, setStatut] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const charger = () =>
    api.get('/api/verification').then(setStatut).catch(() => setStatut(null));
  useEffect(() => { charger(); }, []);

  const choisir = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPhoto(await resizeImage(file));
      setErr(''); setMsg('');
    } catch {
      setErr('Image illisible — choisis une photo JPEG ou PNG.');
    }
  };

  const envoyer = async () => {
    if (!photo) { setErr('Choisis d’abord une photo du justificatif.'); return; }
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await api.post('/api/verification/demande', { justificatif: photo });
      setMsg(r.message || 'Demande envoyée.');
      setPhoto(null);
      charger();
      refreshUser?.();
    } catch (e2) {
      setErr(e2.message || 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="card p-6">
        <div className="mb-4 flex items-center gap-3">
          <Avatar name={`${user?.prenom || ''} ${user?.nom || ''}`} size="lg" photo={user?.photo} />
          <div>
            <p className="font-semibold text-on-surface dark:text-slate-100">{user?.prenom} {user?.nom}</p>
            <p className="text-sm text-on-surface-variant dark:text-slate-400">{user?.role === 'client' ? 'Client' : 'Travailleur'}</p>
          </div>
          {user?.is_verified && (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-900/40 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Icon name="check-circle" size={14} /> Vérifié
            </span>
          )}
        </div>

        <h1 className="mb-2 text-lg font-bold text-on-surface dark:text-slate-100">Badge « Vérifié »</h1>
        <p className="mb-4 text-sm text-on-surface-variant dark:text-slate-400">
          Fais vérifier ton identité avec une photo de ta pièce d’identité ou de ton
          justificatif d’activité. Le badge <strong>✓ Vérifié</strong> rassure les
          clients et les travailleurs. Examen sous 48 h.
        </p>

        {!statut && <p className="text-sm text-slate-400">Chargement…</p>}
        {statut?.is_verified && (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            <Icon name="check-circle" size={18} /> Compte vérifié{statut.verified_at ? ` le ${new Date(statut.verified_at).toLocaleDateString('fr-FR')}` : ''}.
          </p>
        )}
        {statut?.en_attente && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/40 px-4 py-3 text-sm font-medium text-amber-700 dark:text-amber-300">
            <Icon name="clock" size={18} /> Demande en cours d’examen.
          </p>
        )}
        {!statut?.is_verified && !statut?.en_attente && (
          <div>
            <label className="btn btn-secondary mb-3 inline-flex cursor-pointer items-center gap-2">
              <Icon name="camera" size={16} /> Choisir une photo
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={choisir} />
            </label>
            {photo && <img src={photo} alt="Aperçu justificatif" className="mb-3 h-32 w-full rounded-xl object-cover" />}
            <Button className="w-full" loading={busy} onClick={envoyer} disabled={!photo}>
              Soumettre ma demande
            </Button>
          </div>
        )}
        {msg && <p className="mt-3 text-sm font-medium text-emerald-600">{msg}</p>}
        {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      </div>

      <Link
        to="/portefeuille"
        className="card mt-4 flex items-center gap-3 p-4 transition-colors hover:border-brand-300"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300">
          <Icon name="wallet" size={20} />
        </span>
        <span className="flex-1">
          <span className="block font-bold text-slate-900 dark:text-slate-100">Mon portefeuille</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">Recharges, retraits et historique des transactions</span>
        </span>
        <Icon name="arrow-right" size={18} className="text-slate-300" />
      </Link>
    </div>
  );
}
