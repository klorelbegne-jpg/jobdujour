import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../components/ui/Toast';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { formatFCFA, PAIEMENT, STATUT_TACHE } from '../../format';
import PhotoUpload from '../../components/PhotoUpload';
import PreuveGallery from '../../components/PreuveGallery';
import {
  Button,
  Badge,
  Card,
  Avatar,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Icon,
  SkeletonList,
  ConfirmDialog,
} from '../../components/ui';

const statutTone = {
  en_attente: 'orange',
  en_cours: 'blue',
  a_valider: 'violet',
  terminee: 'green',
  annulee: 'slate',
  litige: 'red',
};

export default function ClientDashboard() {
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const [taches, setTaches] = useState([]);
  const [open, setOpen] = useState(null);
  const [candidatures, setCandidatures] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null); // { type, tacheId, titre, montant }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTaches(await api('/taches/client/mes-taches'));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleCandidatures = async (tacheId) => {
    if (open === tacheId) {
      setOpen(null);
      return;
    }
    setOpen(tacheId);
    try {
      const list = await api(`/taches/${tacheId}/candidatures`);
      setCandidatures((prev) => ({ ...prev, [tacheId]: list }));
    } catch (e) {
      setError(e.message);
    }
  };

  const decide = async (candId, statut) => {
    try {
      await api(`/taches/candidatures/${candId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ statut }),
      });
      await load();
      toast(statut === 'acceptee' ? 'Candidature acceptée — le travailleur est assigné.' : 'Candidature refusée.', statut === 'acceptee' ? 'succes' : 'info');
      if (open) {
        const list = await api(`/taches/${open}/candidatures`);
        setCandidatures((prev) => ({ ...prev, [open]: list }));
      }
    } catch (e) {
      setError(e.message);
    }
  };

  const confirmAction = async () => {
    if (!confirm) return;
    setBusy(true);
    setError('');
    try {
      await api(`/taches/${confirm.tacheId}/${confirm.type}`, { method: 'POST' });
      setConfirm(null);
      const msg = { valider: 'Mission validée — paiement libéré au travailleur.', annuler: 'Mission annulée.', litige: 'Litige ouvert — un médiateur va examiner.' };
      toast(msg[confirm.type] || 'Action effectuée.');
      await load();
      await refreshUser?.();
    } catch (e) {
      setError(e.message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const republier = async (t) => {
    setBusy(true);
    setError('');
    try {
      await api(`/taches/${t.id}/republier`, { method: 'POST', body: JSON.stringify({}) });
      toast('Mission republiée — ' + (t.travailleur_prenom || 'le travailleur') + ' a été prévenu directement.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const ask = (type, t) => {
    const messages = {
      valider: `Valider et payer ${formatFCFA(t.budget)} ? Le travailleur recevra le montant après commission.`,
      annuler:
        t.statut === 'en_attente'
          ? 'Annuler cette tâche ? Le budget sera intégralement remboursé sur votre portefeuille.'
          : "Annuler cette tâche ? Des frais s'appliquent et le reste sera remboursé sur votre portefeuille.",
      litige: 'Ouvrir un litige ? Les fonds resteront bloqués jusqu’à la décision de l’administrateur.',
    };
    const labels = { valider: 'Valider et payer', annuler: 'Annuler la tâche', litige: 'Ouvrir le litige' };
    setConfirm({ type, tacheId: t.id, titre: labels[type], message: messages[type], tone: type === 'annuler' ? 'danger' : 'accent' });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <PageHeader
        kicker="Espace client"
        title="Mes tâches"
        description="Suis l'avancement et gère les paiements séquestrés."
        action={
          <div className="flex items-center gap-4">
            <PhotoUpload
              name={user?.prenom || 'Client'}
              photo={user?.photo}
              size="md"
              onUploaded={() => refreshUser?.()}
            />
            <Link to="/client/poster" className="btn btn-accent btn-md">
              <Icon name="plus" size={16} /> Poster une tâche
            </Link>
          </div>
        }
      />

      <ErrorBanner>{error}</ErrorBanner>

      {loading ? (
        <SkeletonList count={3} />
      ) : taches.length === 0 ? (
        <EmptyState
          icon={<Icon name="file" size={28} />}
          title="Aucune tâche pour le moment"
          description="Publie ta première tâche et laisse les travailleurs te trouver."
          action={
            <Link to="/client/poster" className="btn btn-accent btn-md">
              Poster une tâche
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {taches.map((t) => {
            const pa = PAIEMENT[t.statut_paiement] || PAIEMENT.aucun;
            return (
              <Card key={t.id} className="overflow-hidden">
                <div className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Badge tone={statutTone[t.statut] || 'slate'} dot>
                          {STATUT_TACHE[t.statut] || t.statut}
                        </Badge>
                        <Badge tone={pa.tone}>{pa.label}</Badge>
                        <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          #{String(t.id).padStart(3, '0')}
                        </span>
                      </div>
                      <h3 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">{t.titre}</h3>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                        <Icon name="pin" size={15} className="text-slate-400 dark:text-slate-500" /> {t.quartier}
                        <span className="text-slate-300">·</span>
                        <Icon name="calendar" size={15} className="text-slate-400 dark:text-slate-500" /> {t.date_tache}
                        <span className="text-slate-300">·</span>
                        <Icon name="clock" size={15} className="text-slate-400 dark:text-slate-500" /> {t.heure}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-lg font-extrabold text-orange-600 dark:text-orange-400">
                        {Number(t.budget).toLocaleString('fr-FR')}
                        <span className="ml-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">FCFA</span>
                      </div>
                    </div>
                  </div>

                  {/* Photos jointes à la publication */}
                  {Array.isArray(t.photos) && t.photos.length > 0 && (
                    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                      {t.photos.map((src, i) => (
                        <a key={i} href={src} target="_blank" rel="noreferrer" className="block h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-ink-700">
                          <img src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}

                  {t.statut === 'litige' && (
                    <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-400">
                      <Icon name="alert" size={16} /> Litige en cours — fonds bloqués.
                    </p>
                  )}

                  {(t.statut === 'en_cours' || t.statut === 'a_valider') && t.travailleur_nom && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3">
                      <Avatar name={`${t.travailleur_prenom} ${t.travailleur_nom}`} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                          Travailleur retenu
                        </p>
                        <Link to={`/travailleur/${t.travailleur_id}`} className="block truncate text-sm font-bold text-slate-900 hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300">
                          {t.travailleur_prenom} {t.travailleur_nom}
                        </Link>
                      </div>
                      {t.travailleur_tel && (
                        <a
                          href={`tel:${t.travailleur_tel}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-ink-800 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-600/20 hover:bg-emerald-100"
                        >
                          <Icon name="phone" size={14} /> {t.travailleur_tel}
                        </a>
                      )}
                      <Link
                        to={`/conversation/${t.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:opacity-90"
                      >
                        <Icon name="message" size={14} /> Discuter
                      </Link>
                    </div>
                  )}

                  {['a_valider', 'litige', 'terminee'].includes(t.statut) && t.travailleur_id && (
                    <div className="mt-3">
                      {t.statut === 'a_valider' && (
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400">
                          <Icon name="camera" size={14} />
                          Vérifiez les photos de preuve avant de payer.
                        </p>
                      )}
                      <PreuveGallery tacheId={t.id} />
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {t.statut === 'en_attente' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => toggleCandidatures(t.id)}
                        aria-expanded={open === t.id}
                      >
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-100 px-1.5 text-[11px] font-bold text-brand-700 dark:text-brand-300">
                          {t.nb_candidatures}
                        </span>
                        candidature{t.nb_candidatures > 1 ? 's' : ''}
                        <Icon
                          name="chevron-down"
                          size={16}
                          className={`transition-transform ${open === t.id ? 'rotate-180' : ''}`}
                        />
                      </Button>
                    )}

                    {t.statut === 'a_valider' && (
                      <Button variant="accent" size="sm" onClick={() => ask('valider', t)}>
                        <Icon name="check-circle" size={16} /> Valider et payer
                      </Button>
                    )}

                    {(t.statut === 'en_cours' || t.statut === 'a_valider' || t.statut === 'en_attente') && (
                      <>
                        {(t.statut === 'en_cours' || t.statut === 'a_valider') && (
                          <Button variant="secondary" size="sm" onClick={() => ask('litige', t)}>
                            <Icon name="alert" size={16} /> Ouvrir un litige
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => ask('annuler', t)}>
                          <Icon name="x" size={16} /> Annuler
                        </Button>
                      </>
                    )}
                    {t.statut === 'terminee' && t.travailleur_id && (
                      <Button variant="secondary" size="sm" loading={busy} onClick={() => republier(t)}>
                        <Icon name="tool" size={16} /> Republier avec le même travailleur
                      </Button>
                    )}
                  </div>
                </div>

                {open === t.id && (
                  <div className="animate-fade-in border-t border-slate-100 bg-slate-50/60 dark:bg-ink-800/60 p-5">
                    {(candidatures[t.id] || []).length === 0 ? (
                      <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                        Aucune candidature pour le moment.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {(candidatures[t.id] || []).map((c) => (
                          <div
                            key={c.id}
                            className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar name={`${c.prenom} ${c.nom}`} src={c.photo} />
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-slate-100">
                                  {c.prenom} {c.nom}
                                </p>
                                <p className="flex flex-wrap items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
                                  <Icon name="phone" size={14} className="text-slate-400 dark:text-slate-500" /> {c.telephone}
                                  <span className="text-slate-300"> · </span>
                                  <Icon name="star" size={14} className="text-orange-400" />{' '}
                                  {c.note_moyenne ? Number(c.note_moyenne).toFixed(1) : 'Nouveau'}{' '}
                                  <span className="text-slate-400 dark:text-slate-500">({c.nb_avis} avis)</span>
                                  {Number(c.note_moyenne) >= 4.5 && c.nb_avis >= 5 && (
                                    <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-orange-100 dark:bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-700 dark:text-orange-400">
                                      <Icon name="award" size={11} /> Top
                                    </span>
                                  )}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                                  {(c.competences || []).join(' · ') || 'Aucune compétence renseignée'}
                                </p>
                              </div>
                            </div>
                            {c.statut === 'en_attente' ? (
                              <div className="flex shrink-0 gap-2">
                                <Button variant="primary" size="sm" onClick={() => decide(c.id, 'acceptee')}>
                                  Accepter
                                </Button>
                                <Button variant="danger" size="sm" onClick={() => decide(c.id, 'refusee')}>
                                  Refuser
                                </Button>
                              </div>
                            ) : (
                              <Badge tone={c.statut === 'acceptee' ? 'green' : 'red'} dot>
                                {c.statut === 'acceptee' ? 'Accepté' : 'Refusé'}
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {t.statut === 'terminee' && <RateWorker tacheId={t.id} />}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.title}
        tone={confirm?.tone}
        loading={busy}
        onConfirm={confirmAction}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function RateWorker({ tacheId }) {
  const [note, setNote] = useState(5);
  const [commentaire, setCommentaire] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/avis', {
        method: 'POST',
        body: JSON.stringify({ tache_id: tacheId, note, commentaire }),
      });
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  };

  if (done) {
    return (
      <div className="flex items-center justify-center gap-2 border-t border-slate-100 bg-green-50 dark:bg-green-500/10 px-5 py-4 text-center text-sm font-medium text-green-700 dark:text-green-400">
        <Icon name="check-circle" size={18} /> Merci, ton avis a été enregistré.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="border-t border-slate-100 bg-orange-50/50 dark:bg-orange-500/10/50 p-5">
      <p className="mb-2 text-sm font-bold text-slate-900 dark:text-slate-100">Note le travailleur</p>
      <div className="mb-3 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => setNote(n)}
            className={`transition-transform hover:scale-110 ${n <= note ? 'text-orange-400' : 'text-slate-300'}`}
            aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          >
            <Icon name="star" size={26} className={n <= note ? 'fill-current' : ''} />
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          placeholder="Commentaire (optionnel)"
          className="input flex-1"
        />
        <Button type="submit" variant="accent" size="md">
          Envoyer mon avis
        </Button>
      </div>
      <ErrorBanner>{error}</ErrorBanner>
    </form>
  );
}