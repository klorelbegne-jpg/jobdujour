import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { formatFCFA } from '../../format';
import { formatDistance } from '../../geo';
import {
  Badge,
  Button,
  Card,
  Avatar,
  ErrorBanner,
  Spinner,
  Icon,
  ConfirmDialog,
} from '../../components/ui';
import PreuveUpload from '../../components/PreuveUpload';
import PreuveGallery from '../../components/PreuveGallery';

export default function TaskDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [tache, setTache] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [applied, setApplied] = useState(false);
  const [confirmFin, setConfirmFin] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // 'annuler' | 'litige'
  const [litigeMotif, setLitigeMotif] = useState('');
  const [busy, setBusy] = useState(false);
  const [nbPreuves, setNbPreuves] = useState(0);

  const load = useCallback(async () => {
    try {
      const t = await api(`/taches/${id}`);
      setTache(t);
      setApplied(!!t.deja_postule);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const postuler = async () => {
    setError('');
    try {
      await api(`/taches/${id}/postuler`, { method: 'POST' });
      setApplied(true);
    } catch (e) {
      setError(e.message);
    }
  };

  const declarerFin = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/taches/${id}/terminer`, { method: 'POST' });
      setConfirmFin(false);
      await load();
    } catch (e) {
      setError(e.message);
      setConfirmFin(false);
    } finally {
      setBusy(false);
    }
  };

  const annuler = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/taches/${id}/annuler`, { method: 'POST' });
      setConfirmAction(null);
      await load();
    } catch (e) {
      setError(e.message);
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  const ouvrirLitige = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/taches/${id}/litige`, {
        method: 'POST',
        body: JSON.stringify({ motif: litigeMotif }),
      });
      setConfirmAction(null);
      setLitigeMotif('');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const isRetenu = !!tache && tache.travailleur_id === user?.id;

  if (loading) return <Spinner label="Chargement de la tâche…" />;

  if (!tache) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <Card className="p-10 text-center">
          <div className="mb-3 flex justify-center text-slate-300">
            <Icon name="search" size={40} />
          </div>
          <p className="text-slate-600 dark:text-slate-300">{error || 'Tâche introuvable'}</p>
          <Link to="/travailleur/taches" className="btn btn-secondary btn-md mt-5">
            Retour aux tâches
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link
        to="/travailleur/taches"
        className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 dark:text-slate-400 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
      >
        <Icon name="arrow-left" size={16} className="mr-1 inline" /> Retour aux tâches
      </Link>

      <Card className="overflow-hidden">
        {/* En-tête blueprint */}
        <div className="noise relative overflow-hidden bg-primary p-6 text-white sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-orange-500/20 blur-3xl" aria-hidden />
          <div className="relative">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge tone="orange" dot>
                {tache.categorie}
              </Badge>
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                #{String(tache.id).padStart(3, '0')}
              </span>
            </div>
            <h1 className="text-balance text-2xl font-extrabold leading-tight sm:text-3xl">{tache.titre}</h1>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-300">
              <span className="flex items-center gap-1">
                <Icon name="pin" size={15} /> {tache.quartier || 'Yaoundé'}
                {tache.distance_km != null && (
                  <span className="rounded-full bg-white/15 dark:bg-ink-800/15 px-2 py-0.5 text-xs font-semibold">
                    à {formatDistance(tache.distance_km)}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1">
                <Icon name="calendar" size={15} /> {tache.date_tache || '—'}
              </span>
              <span className="flex items-center gap-1">
                <Icon name="clock" size={15} /> {tache.heure || '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          {/* Budget */}
          <div className="flex items-center justify-between rounded-2xl bg-orange-50 dark:bg-orange-500/10 p-4 ring-1 ring-inset ring-orange-600/10">
            <span className="text-sm font-medium text-orange-700 dark:text-orange-400">Budget proposé</span>
            <span className="font-mono text-2xl font-extrabold text-orange-600 dark:text-orange-400">
              {Number(tache.budget).toLocaleString('fr-FR')}
              <span className="ml-1 text-xs font-medium text-orange-400">FCFA</span>
            </span>
          </div>

          {/* Description */}
          {/* Photos du job fournies par le client */}
          {Array.isArray(tache.photos) && tache.photos.length > 0 && (
            <div>
              <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                Photos du job
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {tache.photos.map((src, i) => (
                  <a key={i} href={src} target="_blank" rel="noreferrer" className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 dark:border-ink-700">
                    <img src={src} alt={`Photo du job ${i + 1}`} className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
              Description
            </h2>
            <p className="whitespace-pre-line leading-relaxed text-slate-600 dark:text-slate-300">
              {tache.description || 'Aucune description fournie.'}
            </p>
          </div>

          {/* Client */}
          <div>
            <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
              Client
            </h2>
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 p-4">
              <Avatar name={`${tache.client_prenom} ${tache.client_nom}`} size="md" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {tache.client_prenom} {tache.client_nom}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">Client vérifié</p>
              </div>
            </div>
          </div>

          {tache.whatsapp && (
            <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 dark:bg-green-500/10 p-4">
              <span className="text-green-600">
                <Icon name="phone" size={22} />
              </span>
              <div>
                <p className="text-xs uppercase tracking-wide text-green-700 dark:text-green-400">WhatsApp du client</p>
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{tache.whatsapp}</p>
              </div>
            </div>
          )}

          {tache.statut_paiement === 'bloque' && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 p-4">
              <span className="text-emerald-600">
                <Icon name="shield" size={22} />
              </span>
              <div>
                <p className="text-xs uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Paiement garanti</p>
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {formatFCFA(tache.montant_bloque)} bloqués sur le portefeuille du client
                </p>
              </div>
            </div>
          )}

          {isRetenu && tache.travailleur_id && (
            <Link
              to={`/conversation/${tache.id}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 dark:bg-brand-900/50/60 p-4 transition-colors hover:bg-brand-50 dark:hover:bg-brand-900/50"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-brand text-white">
                  <Icon name="message" size={18} />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                    Discuter avec votre client
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Messages privés pour préciser la mission
                  </span>
                </span>
              </span>
              <Icon name="arrow-right" size={18} className="text-brand-600" />
            </Link>
          )}

          {tache.statut === 'en_cours' && isRetenu && (
            <PreuveUpload tacheId={tache.id} onChange={setNbPreuves} />
          )}

          {(tache.statut === 'a_valider' || tache.statut === 'litige' || tache.statut === 'terminee') && (
            <PreuveGallery tacheId={tache.id} titre="Vos preuves déposées" />
          )}

          <ErrorBanner>{error}</ErrorBanner>

          {tache.statut === 'en_attente' && !applied && (
            <Button variant="accent" size="lg" className="w-full" onClick={postuler}>
              <Icon name="send" size={18} /> Postuler à cette tâche
            </Button>
          )}
          {tache.statut === 'en_attente' && applied && (
            <Button variant="secondary" size="lg" className="w-full" disabled>
              <Icon name="check-circle" size={18} /> Candidature envoyée
            </Button>
          )}
          {tache.statut === 'en_cours' && isRetenu && (
            <>
              <Button
                variant="accent"
                size="lg"
                className="w-full"
                onClick={() => setConfirmFin(true)}
                disabled={nbPreuves === 0}
              >
                <Icon name="check-circle" size={18} /> J'ai terminé
              </Button>
              {nbPreuves === 0 && (
                <p className="-mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
                  Ajoutez au moins une photo de preuve pour déclarer la fin.
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" onClick={() => setConfirmAction('annuler')}>
                  Annuler la tâche
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmAction('litige')}>
                  Ouvrir un litige
                </Button>
              </div>
            </>
          )}
          {tache.statut === 'a_valider' && isRetenu && (
            <div className="space-y-3">
              <div className="rounded-xl bg-violet-50 dark:bg-violet-500/10 px-4 py-3 text-center text-sm font-medium text-violet-700 dark:text-violet-400">
                En attente de validation du client — vous serez payé automatiquement après délai.
              </div>
              <Button variant="secondary" size="sm" className="w-full" onClick={() => setConfirmAction('litige')}>
                Ouvrir un litige
              </Button>
            </div>
          )}
          {tache.statut === 'en_cours' && !isRetenu && (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400">Tâche en cours avec un autre travailleur.</p>
          )}
          {tache.statut === 'terminee' && (
            <p className="flex items-center justify-center gap-1.5 text-center text-sm font-medium text-emerald-600">
              <Icon name="check-circle" size={18} /> Tâche terminée et payée.
            </p>
          )}
          {tache.statut === 'annulee' && (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400">Cette tâche a été annulée.</p>
          )}
          {tache.statut === 'litige' && (
            <p className="flex items-center justify-center gap-1.5 text-center text-sm font-medium text-red-600 dark:text-red-400">
              <Icon name="alert" size={18} /> Litige en cours — fonds bloqués.
            </p>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmFin}
        title="Confirmer la fin de la tâche"
        message="Le client recevra vos photos de preuve pour vérifier le travail, puis sera invité à valider et à vous payer. Les fonds seront libérés automatiquement après délai."
        confirmLabel="J'ai terminé"
        loading={busy}
        onConfirm={declarerFin}
        onCancel={() => setConfirmFin(false)}
      />

      <ConfirmDialog
        open={confirmAction === 'annuler'}
        title="Annuler la tâche ?"
        message="Le client sera intégralement remboursé sur son portefeuille. Vous renoncez à cette mission."
        confirmLabel="Oui, annuler"
        tone="danger"
        loading={busy}
        onConfirm={annuler}
        onCancel={() => setConfirmAction(null)}
      />

      {confirmAction === 'litige' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setConfirmAction(null);
          }}
        >
          <Card className="w-full max-w-md p-6">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">Ouvrir un litige</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Les fonds resteront bloqués jusqu'à la décision de l'administrateur. Expliquez le motif.
            </p>
            <textarea
              value={litigeMotif}
              onChange={(e) => setLitigeMotif(e.target.value)}
              rows={3}
              placeholder="Ex : le client ne répond plus depuis 2 jours…"
              className="input mt-4 w-full"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmAction(null)} disabled={busy}>
                Retour
              </Button>
              <Button variant="danger" size="sm" onClick={ouvrirLitige} disabled={busy}>
                {busy ? 'Envoi…' : 'Confirmer le litige'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}