import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, Field, ErrorBanner, Spinner, PageHeader, Icon } from '../../components/ui';
import PhotoUpload from '../../components/PhotoUpload';

export default function Profile() {
  const { refreshUser } = useAuth();
  const [profil, setProfil] = useState(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [allComp, setAllComp] = useState([]);
  const [selected, setSelected] = useState([]);
  const [disponibilite, setDisponibilite] = useState(false);
  const [photo, setPhoto] = useState('');
  const [bio, setBio] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [avis, setAvis] = useState([]);

  const load = useCallback(async () => {
    try {
      const [p, comps] = await Promise.all([api('/travailleur/profil'), api('/competences')]);
      setProfil(p);
      setAllComp(comps);
      setSelected(p.competences.map((c) => c.nom));
      setDisponibilite(!!p.disponibilite);
      setPhoto(p.photo || '');
      setBio(p.bio || '');
      try {
        setAvis(await api(`/avis?travailleur_id=${p.id}`));
      } catch {
        setAvis([]);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (nom) =>
    setSelected((prev) => (prev.includes(nom) ? prev.filter((c) => c !== nom) : [...prev, nom]));

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api('/travailleur/profil', {
        method: 'PUT',
        body: JSON.stringify({ competences: selected, disponibilite, photo, bio }),
      });
      setMsg('Profil enregistré.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const sharePosition = () => {
    if (!navigator.geolocation) {
      setError('La géolocalisation n’est pas supportée par ce navigateur.');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await api('/position', {
            method: 'PUT',
            body: JSON.stringify({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            }),
          });
          setMsg('Position enregistrée — les distances s’afficheront sur les tâches.');
          await load();
          await refreshUser?.();
        } catch (e) {
          setError(e.message);
        } finally {
          setGeoBusy(false);
        }
      },
      () => {
        setError('Position refusée — autorise la géolocalisation dans ton navigateur.');
        setGeoBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const clearPosition = async () => {
    try {
      await api('/position', { method: 'PUT', body: JSON.stringify({ latitude: null, longitude: null }) });
      setMsg('Position effacée.');
      await load();
      await refreshUser?.();
    } catch (e) {
      setError(e.message);
    }
  };

  if (loading) return <Spinner />;

  const initials = profil ? (profil.prenom?.[0] || '') + (profil.nom?.[0] || '') : '';

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <PageHeader kicker="Espace travailleur" title="Mon profil" description="Gère tes compétences et ta disponibilité." />

      {/* Carte identité */}
      {profil && (
        <div className="noise relative mb-6 overflow-hidden rounded-2xl bg-primary p-6 text-white shadow-lift sm:p-7">
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-orange-500/20 blur-3xl" aria-hidden />
          <div className="relative">
            <PhotoUpload
              name={`${profil.prenom} ${profil.nom}`}
              photo={profil.photo}
              size="lg"
              onUploaded={async (photo) => {
                setPhoto(photo);
                await load();
                await refreshUser?.();
              }}
            />
            <p className="mt-3 flex items-center gap-2 truncate text-xl font-extrabold">
              {profil.prenom} {profil.nom}
              {profil.is_verified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                  <Icon name="check-circle" size={12} /> Vérifié
                </span>
              ) : null}
            </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-300">
                <Icon name="star" size={14} className="fill-current text-orange-400" />
                {profil.note_moyenne ? profil.note_moyenne.toFixed(1) : 'Nouveau'}
                <span className="text-slate-500 dark:text-slate-400">·</span>
                {profil.nb_avis} avis
              </p>
              <span
                className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  disponibilite ? 'bg-green-500/20 text-green-300' : 'bg-white/10 text-slate-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${disponibilite ? 'bg-green-400' : 'bg-slate-400'}`} />
                {disponibilite ? "Disponible aujourd'hui" : 'Non disponible'}
              </span>
            </div>
          </div>
      )}

      <ErrorBanner>{error}</ErrorBanner>
      {msg && (
        <div className="mb-4 rounded-xl bg-green-50 dark:bg-green-500/10 px-4 py-3 text-sm font-medium text-green-700 dark:text-green-400 ring-1 ring-inset ring-green-600/15">
          {msg}
        </div>
      )}

      <form onSubmit={save} className="card space-y-6 p-6">
        <Field label="Compétences" hint="Coche tes savoir-faire. Ils apparaîtront sur tes candidatures.">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {allComp.map((c) => {
              const active = selected.includes(c.nom);
              return (
                <label
                  key={c.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-all ${
                    active
                      ? 'border-orange-500 bg-orange-50 font-medium text-orange-700'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggle(c.nom)}
                    className="h-4 w-4 accent-orange-500"
                  />
                  {c.nom}
                </label>
              );
            })}
          </div>
        </Field>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 p-4">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Disponibilité</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Signale que tu es disponible aujourd'hui</p>
          </div>
          <label className="inline-flex cursor-pointer items-center">
            <input
              type="checkbox"
              checked={disponibilite}
              onChange={(e) => setDisponibilite(e.target.checked)}
              className="peer sr-only"
            />
            <span className="relative h-7 w-12 rounded-full bg-slate-300 transition-colors peer-checked:bg-orange-500">
              <span className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white dark:bg-ink-800 shadow transition-transform peer-checked:translate-x-5" />
            </span>
          </label>
        </div>

        {/* Position GPS */}
        <div className="rounded-xl border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ma position</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {profil?.latitude != null
                  ? `Partagée : ${Number(profil.latitude).toFixed(4)}, ${Number(profil.longitude).toFixed(4)}`
                  : 'Partage ta position pour voir la distance des tâches et la carte.'}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={sharePosition} disabled={geoBusy}>
                <Icon name="pin" size={15} /> {geoBusy ? '…' : profil?.latitude != null ? 'Actualiser' : 'Partager'}
              </Button>
              {profil?.latitude != null && (
                <Button type="button" variant="ghost" size="sm" onClick={clearPosition}>
                  Effacer
                </Button>
              )}
            </div>
          </div>
        </div>

        <Field label="Bio" htmlFor="bio" hint="Présente-toi en quelques phrases — visible sur ton profil public.">
          <textarea
            id="bio"
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="input resize-none"
            placeholder="Ex. : plombier à Biteng depuis 8 ans, disponible week-ends…"
          />
        </Field>

        <Field label="Photo (URL ou initiales)" htmlFor="photo">
          <input
            id="photo"
            value={photo}
            onChange={(e) => setPhoto(e.target.value)}
            placeholder="https://… ou JD"
            className="input"
          />
        </Field>

        <Button type="submit" variant="accent" size="lg" className="w-full">
          Enregistrer
        </Button>
      </form>

      {/* Avis reçus des clients */}
      <div className="card mt-6 p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-on-surface dark:text-slate-100">
          <Icon name="star" size={18} className="text-orange-400" />
          Avis reçus
          {profil?.nb_avis > 0 && (
            <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              {profil.note_moyenne?.toFixed(1)} · {profil.nb_avis} avis
            </span>
          )}
        </h2>
        {avis.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Aucun avis pour le moment — ils apparaîtront après tes missions terminées.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {avis.map((a) => (
              <li key={a.id} className="rounded-xl border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {a.client_prenom} {a.client_nom?.[0]}.
                  </p>
                  <span className="flex items-center gap-0.5 text-sm font-bold text-orange-500">
                    <Icon name="star" size={14} className="fill-current" />
                    {a.note}/5
                  </span>
                </div>
                {a.commentaire && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">« {a.commentaire} »</p>
                )}
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  {new Date(a.date_avis.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}