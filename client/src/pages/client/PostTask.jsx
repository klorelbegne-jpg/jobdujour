import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { formatFCFA } from '../../format';
import { Button, Field, ErrorBanner, PageHeader, Icon } from '../../components/ui';
import { resizeImage } from '../../components/PhotoUpload';

const CATEGORIES = [
  'Ménage', 'Plomberie', 'Électricité', 'Jardinage', 'Maçonnerie',
  'Livraison', 'Informatique', 'Couture', 'Mécanique', 'Baby-sitting',
];
const QUARTIERS = ['Biteng', 'Odza', 'Mvog-Mbi', 'Mvog-Ada', 'Nlongkak', 'Bastos', 'Emana', 'Etoudi', 'Nkolbisson', 'Melen'];

export default function PostTask() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const [geo, setGeo] = useState(null); // { latitude, longitude }
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [form, setForm] = useState({
    titre: '',
    categorie: 'Ménage',
    description: '',
    quartier: 'Mvog-Mbi',
    date_tache: '',
    heure: '',
    budget: '',
    whatsapp: '',
  });
  const [photos, setPhotos] = useState([]); // data URLs, 1–3 obligatoires
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const pickPhotos = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 3 - photos.length);
    e.target.value = '';
    if (!files.length) return;
    setError('');
    setPhotoBusy(true);
    try {
      const ajouts = [];
      for (const f of files) ajouts.push(await resizeImage(f, 640));
      setPhotos((prev) => [...prev, ...ajouts].slice(0, 3));
    } catch {
      setError('Impossible de lire une image.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (photos.length === 0) {
      setError('Ajoute au moins une photo du travail à réaliser.');
      return;
    }
    setLoading(true);
    try {
      await api('/taches', {
        method: 'POST',
        body: JSON.stringify({ ...form, budget: Number(form.budget), photos, ...(geo || {}) }),
      });
      await refreshUser?.();
      navigate('/client/tableau');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const locate = () => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Géolocalisation non supportée par ce navigateur.');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setGeoBusy(false);
      },
      () => {
        setGeoError('Position refusée — autorise la géolocalisation.');
        setGeoBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const today = new Date().toISOString().split('T')[0];
  const solde = user?.solde ?? 0;
  const budgetNum = Number(form.budget) || 0;
  const insuffisant = budgetNum > solde;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader
        kicker="Nouvelle tâche"
        title="Poster une tâche"
        description="Décris le travail — les travailleurs disponibles arrivent en un clic."
      />

      <ErrorBanner>{error}</ErrorBanner>

      <form onSubmit={submit} className="space-y-5">
        <div className="card space-y-5 p-6">
          <SectionTitle icon="file" title="Infos du job" />
          <Field label="Titre *" htmlFor="titre">
            <input
              id="titre"
              required
              value={form.titre}
              onChange={(e) => setForm({ ...form, titre: e.target.value })}
              placeholder="Ex : Décharger un camion à Mvog-Mbi"
              className="input"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Catégorie *" htmlFor="categorie">
              <select
                id="categorie"
                value={form.categorie}
                onChange={(e) => setForm({ ...form, categorie: e.target.value })}
                className="input"
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Quartier" htmlFor="quartier">
              <select
                id="quartier"
                value={form.quartier}
                onChange={(e) => setForm({ ...form, quartier: e.target.value })}
                className="input"
              >
                {QUARTIERS.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Description" htmlFor="description">
            <textarea
              id="description"
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Décris le travail, le matériel fourni, les conditions…"
              className="input resize-y"
            />
          </Field>
        </div>

        {/* Photos du job — obligatoires (aident les travailleurs à cerner la mission) */}
        <div className="card space-y-4 p-6">
          <SectionTitle icon="camera" title="Photos du job" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Montre le lieu ou le matériel concerné — au moins <strong>1 photo</strong>, 3 max.
          </p>
          <div className="flex flex-wrap gap-3">
            {photos.map((p, i) => (
              <div key={i} className="group relative h-24 w-24 overflow-hidden rounded-xl border border-slate-200 dark:border-ink-700">
                <img src={p} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  aria-label="Retirer la photo"
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
            {photos.length < 3 && (
              <label
                className={`flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-slate-400 transition-colors hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300 ${
                  photos.length === 0 ? 'border-orange-300 bg-orange-50/60 dark:bg-orange-500/10' : 'border-slate-200 dark:border-ink-600'
                }`}
              >
                <Icon name={photoBusy ? 'loader' : 'camera'} size={22} className={photoBusy ? 'animate-spin' : ''} />
                <span className="text-[10px] font-semibold uppercase tracking-wide">
                  {photoBusy ? '…' : photos.length === 0 ? 'Requis' : 'Ajouter'}
                </span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={pickPhotos} disabled={photoBusy} />
              </label>
            )}
          </div>
          {photos.length === 0 && (
            <p className="text-xs font-medium text-orange-600 dark:text-orange-400">
              * Photos obligatoires pour publier.
            </p>
          )}
        </div>

        <div className="card space-y-5 p-6">
          <SectionTitle icon="pin" title="Lieu & Horaire" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date *" htmlFor="date">
              <input
                id="date"
                type="date"
                min={today}
                required
                value={form.date_tache}
                onChange={(e) => setForm({ ...form, date_tache: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Heure *" htmlFor="heure">
              <input
                id="heure"
                type="time"
                required
                value={form.heure}
                onChange={(e) => setForm({ ...form, heure: e.target.value })}
                className="input"
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 px-4 py-3">
            <Icon name="pin" size={16} className="text-brand-700 dark:text-brand-300" />
            {geo ? (
              <>
                <span class="text-sm font-medium text-emerald-700">
                  Position jointe : {geo.latitude.toFixed(4)}, {geo.longitude.toFixed(4)}
                </span>
                <button type="button" onClick={() => setGeo(null)} className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400">
                  Retirer
                </button>
              </>
            ) : (
              <>
                <span className="text-sm text-slate-500 dark:text-slate-400">Ajouter la position exacte du job (optionnel)</span>
                <Button type="button" variant="secondary" size="sm" onClick={locate} disabled={geoBusy}>
                  <Icon name="pin" size={15} /> {geoBusy ? 'Localisation…' : 'Utiliser ma position'}
                </Button>
              </>
            )}
          </div>
          {geoError && <p className="text-sm font-medium text-red-600 dark:text-red-400">{geoError}</p>}
        </div>

        <div className="card space-y-5 p-6">
          <SectionTitle icon="banknote" title="Rémunération & Contact" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Budget (FCFA) *" htmlFor="budget">
              <input
                id="budget"
                type="number"
                min="500"
                step="500"
                required
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
                className="input font-mono"
              />
            </Field>
            <Field label="Numéro WhatsApp *" htmlFor="whatsapp">
              <input
                id="whatsapp"
                required
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                placeholder="6XXXXXXXX"
                className="input font-mono"
              />
            </Field>
          </div>
        </div>

        {/* Récapitulatif de paiement */}
        <div
          className={`rounded-2xl border p-5 ${
            insuffisant ? 'border-red-200 bg-red-50' : 'border-orange-200 bg-orange-50/60'
          }`}
        >
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                insuffisant ? 'bg-red-100 text-red-600' : 'bg-orange-100 text-orange-600'
              }`}
            >
              <Icon name={insuffisant ? 'alert' : 'shield'} size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {budgetNum > 0
                  ? `${formatFCFA(budgetNum)} seront bloqués sur votre portefeuille`
                  : 'Le budget sera bloqué sur votre portefeuille'}
              </p>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                Solde actuel : <span className="font-mono font-semibold">{formatFCFA(solde)}</span>
              </p>
              {insuffisant && (
                <p className="mt-1 text-sm font-medium text-red-600 dark:text-red-400">
                  Solde insuffisant — rechargez votre portefeuille pour publier.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-center font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500 sm:text-left">
            Paiement : Espèces · Orange Money · MTN MoMo
          </p>
          {insuffisant ? (
            <Link to="/portefeuille" className="btn btn-primary btn-lg">
              <Icon name="wallet" size={18} /> Recharger mon portefeuille
            </Link>
          ) : (
            <Button type="submit" variant="accent" size="lg" disabled={loading}>
              {loading ? 'Publication…' : 'Publier ma tâche'}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

function SectionTitle({ icon, title }) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
      <span className="text-brand-700 dark:text-brand-300">
        <Icon name={icon} size={18} />
      </span>
      <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">{title}</h2>
    </div>
  );
}