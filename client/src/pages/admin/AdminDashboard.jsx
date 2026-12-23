import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { formatFCFA, TRANSACTION, STATUT_TACHE } from '../../format';
import {
  Badge,
  Button,
  Card,
  StatCard,
  EmptyState,
  ErrorBanner,
  Spinner,
  PageHeader,
  Icon,
  ConfirmDialog,
} from '../../components/ui';

const roleTone = { client: 'blue', travailleur: 'orange', admin: 'violet' };
const statutTone = {
  en_attente: 'orange',
  en_cours: 'blue',
  a_valider: 'violet',
  terminee: 'green',
  annulee: 'slate',
  litige: 'red',
};

const TABS = [
  { key: 'utilisateurs', label: 'Utilisateurs', icon: 'users' },
  { key: 'taches', label: 'Tâches', icon: 'clipboard' },
  { key: 'transactions', label: 'Transactions', icon: 'wallet' },
  { key: 'litiges', label: 'Litiges', icon: 'alert' },
  { key: 'verifications', label: 'Vérifications', icon: 'shield' },
];

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [taches, setTaches] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [litiges, setLitiges] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [tab, setTab] = useState('utilisateurs');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null); // { litigeId, decision, titre, message }
  const [deleteTarget, setDeleteTarget] = useState(null); // tâche à supprimer
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [s, u, t, trx, lg, vf] = await Promise.all([
        api('/admin/stats'),
        api('/admin/utilisateurs'),
        api('/admin/taches'),
        api('/admin/transactions?pageSize=100'),
        api('/admin/litiges'),
        api('/admin/verifications'),
      ]);
      setStats(s);
      setUsers(u);
      setTaches(t);
      setTransactions(trx.transactions);
      setLitiges(lg);
      setVerifications(vf.demandes || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const deleteTache = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError('');
    try {
      await api(`/admin/taches/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(e.message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const suspend = async (u) => {
    try {
      await api(`/admin/utilisateurs/${u.id}/suspendre`, {
        method: 'PUT',
        body: JSON.stringify({ suspendu: !u.suspendu }),
      });
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const traiterVerification = async (id, action) => {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/verifications/${id}/${action}`, { method: 'POST' });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const trancher = async () => {
    if (!confirm) return;
    setBusy(true);
    setError('');
    try {
      await api(`/admin/litiges/${confirm.litigeId}/trancher`, {
        method: 'POST',
        body: JSON.stringify({ decision: confirm.decision }),
      });
      setConfirm(null);
      await load();
    } catch (e) {
      setError(e.message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;

  const cards = [
    { label: 'Clients', value: stats?.clients ?? 0, icon: 'user', tone: 'blue' },
    { label: 'Travailleurs', value: stats?.travailleurs ?? 0, icon: 'award', tone: 'orange' },
    { label: 'Tâches postées', value: stats?.taches ?? 0, icon: 'clipboard', tone: 'violet' },
    { label: 'Tâches terminées', value: stats?.terminees ?? 0, icon: 'check-circle', tone: 'green' },
    { label: 'Fonds bloqués', value: stats?.fonds_bloques ?? 0, icon: 'shield', tone: 'orange', money: true },
    { label: 'Commissions perçues', value: stats?.commissions ?? 0, icon: 'trending-up', tone: 'green', money: true },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader
        kicker="Administration"
        title="Tableau de bord"
        description="Vue d'ensemble, transactions et litiges."
      />

      <ErrorBanner>{error}</ErrorBanner>

      {/* Cartes stats */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {cards.map((c) => (
          <StatCard
            key={c.label}
            icon={c.icon}
            label={c.label}
            value={c.money ? formatFCFA(c.value) : c.value}
            tone={c.tone}
          />
        ))}
      </div>

      {/* Onglets */}
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 p-1 no-scrollbar">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              tab === t.key ? 'bg-brand-900 text-white shadow-card' : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <Icon name={t.icon} size={16} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Utilisateurs */}
      {tab === 'utilisateurs' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Utilisateurs</h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{users.length} comptes</span>
          </div>
          {users.length === 0 ? (
            <EmptyState icon={<Icon name="users" size={26} />} title="Aucun utilisateur" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-ink-800 text-left font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Nom</th>
                    <th className="px-5 py-3 font-medium">Téléphone</th>
                    <th className="px-5 py-3 font-medium">Rôle</th>
                    <th className="px-5 py-3 font-medium">Solde</th>
                    <th className="px-5 py-3 font-medium">Statut</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-ink-800/60">
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">
                        {u.prenom} {u.nom}
                      </td>
                      <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-300">{u.telephone}</td>
                      <td className="px-5 py-3">
                        <Badge tone={roleTone[u.role] || 'slate'}>{u.role}</Badge>
                      </td>
                      <td className="px-5 py-3 font-mono text-slate-700 dark:text-slate-300">{formatFCFA(u.solde)}</td>
                      <td className="px-5 py-3">
                        {u.suspendu ? (
                          <Badge tone="red" dot>
                            Suspendu
                          </Badge>
                        ) : (
                          <Badge tone="green" dot>
                            Actif
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {u.role !== 'admin' && (
                          <Button
                            variant={u.suspendu ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => suspend(u)}
                          >
                            {u.suspendu ? 'Réactiver' : 'Suspendre'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Tâches */}
      {tab === 'taches' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Tâches</h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{taches.length} tâches</span>
          </div>
          {taches.length === 0 ? (
            <EmptyState icon={<Icon name="clipboard" size={26} />} title="Aucune tâche" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-ink-800 text-left font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Titre</th>
                    <th className="px-5 py-3 font-medium">Client</th>
                    <th className="px-5 py-3 font-medium">Budget</th>
                    <th className="px-5 py-3 font-medium">Statut</th>
                    <th className="px-5 py-3 font-medium">Paiement</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {taches.map((t) => (
                    <tr key={t.id} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-ink-800/60">
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{t.titre}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                        {t.client_prenom} {t.client_nom}
                      </td>
                      <td className="px-5 py-3 font-mono font-semibold text-orange-600 dark:text-orange-400">
                        {formatFCFA(t.budget)}
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={statutTone[t.statut] || 'slate'} dot>
                          {STATUT_TACHE[t.statut] || t.statut}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={t.statut_paiement === 'bloque' ? 'orange' : t.statut_paiement === 'libere' ? 'green' : t.statut_paiement === 'litige' ? 'red' : 'slate'}>
                          {t.statut_paiement}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(t)}>
                          Supprimer
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Transactions */}
      {tab === 'transactions' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Transactions</h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{transactions.length} récentes</span>
          </div>
          {transactions.length === 0 ? (
            <EmptyState icon={<Icon name="wallet" size={26} />} title="Aucune transaction" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-ink-800 text-left font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Utilisateur</th>
                    <th className="px-5 py-3 font-medium">Type</th>
                    <th className="px-5 py-3 font-medium">Montant</th>
                    <th className="px-5 py-3 font-medium">Référence</th>
                    <th className="px-5 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => {
                    const meta = TRANSACTION[t.type] || { label: t.type };
                    return (
                      <tr key={t.id} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-ink-800/60">
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {t.user_prenom} {t.user_nom}
                          <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">({t.user_role})</span>
                        </td>
                        <td className="px-5 py-3">
                          <Badge tone={meta.tone || 'slate'}>{meta.label}</Badge>
                        </td>
                        <td className="px-5 py-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {formatFCFA(t.montant)}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {t.reference || '—'}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-400 dark:text-slate-500">{t.date_creation}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Litiges */}
      {tab === 'litiges' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Litiges</h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{litiges.length} dossier(s)</span>
          </div>
          {litiges.length === 0 ? (
            <EmptyState icon={<Icon name="check-circle" size={26} />} title="Aucun litige" />
          ) : (
            <div className="space-y-3 p-5">
              {litiges.map((l) => (
                <div key={l.id} className="rounded-xl border border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{l.titre}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        Ouvert par {l.ouvert_prenom} {l.ouvert_nom}
                        {l.motif ? ` — ${l.motif}` : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-orange-600 dark:text-orange-400">
                        {formatFCFA(l.montant_bloque)} bloqués
                      </p>
                    </div>
                    <Badge tone={l.statut === 'ouvert' ? 'red' : 'green'} dot>
                      {l.statut === 'ouvert' ? 'Ouvert' : `Tranché (${l.decision})`}
                    </Badge>
                  </div>
                  {l.statut === 'ouvert' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          setConfirm({
                            litigeId: l.id,
                            decision: 'rembourser',
                            titre: 'Rembourser le client',
                            message: `Rembourser intégralement ${formatFCFA(l.montant_bloque)} au client ?`,
                          })
                        }
                      >
                        Rembourser le client
                      </Button>
                      <Button
                        variant="accent"
                        size="sm"
                        onClick={() =>
                          setConfirm({
                            litigeId: l.id,
                            decision: 'liberer',
                            titre: 'Libérer au travailleur',
                            message: `Payer le travailleur (${formatFCFA(l.montant_bloque)} moins commission) ?`,
                          })
                        }
                      >
                        Libérer au travailleur
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setConfirm({
                            litigeId: l.id,
                            decision: 'partager',
                            titre: 'Partager les fonds',
                            message: `Partager ${formatFCFA(l.montant_bloque)} à parts égales entre le client et le travailleur ?`,
                          })
                        }
                      >
                        Partager
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'verifications' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Demandes de vérification</h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{verifications.length} en attente</span>
          </div>
          {verifications.length === 0 ? (
            <EmptyState icon={<Icon name="check-circle" size={26} />} title="Aucune demande en attente" />
          ) : (
            <div className="space-y-3 p-5">
              {verifications.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 p-4">
                  {v.justificatif && (
                    <a href={v.justificatif} target="_blank" rel="noreferrer">
                      <img src={v.justificatif} alt="Justificatif" className="h-20 w-20 rounded-lg object-cover" />
                    </a>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-900 dark:text-slate-100">{v.prenom} {v.nom}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {v.role === 'client' ? 'Client' : 'Travailleur'} · {v.telephone} · {v.quartier || v.ville}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" loading={busy} onClick={() => traiterVerification(v.id, 'valider')}>
                      Valider
                    </Button>
                    <Button variant="secondary" size="sm" loading={busy} onClick={() => traiterVerification(v.id, 'rejeter')}>
                      Rejeter
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.titre}
        message={confirm?.message}
        confirmLabel="Confirmer"
        loading={busy}
        onConfirm={trancher}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Supprimer cette tâche ?"
        message={`« ${deleteTarget?.titre} » sera définitivement supprimée.${
          deleteTarget?.statut_paiement === 'bloque' && deleteTarget?.montant_bloque > 0
            ? ` Les ${formatFCFA(deleteTarget.montant_bloque)} bloqués seront remboursés au client.`
            : ''
        }`}
        confirmLabel="Supprimer"
        tone="danger"
        loading={busy}
        onConfirm={deleteTache}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}