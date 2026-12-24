import { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from '../components/ui/Toast';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { formatFCFA, TRANSACTION } from '../format';
import {
  Button,
  Card,
  Badge,
  PageHeader,
  Icon,
  ErrorBanner,
  Skeleton,
  ConfirmDialog,
} from '../components/ui';

const MOYENS = [
  { id: 'orange_money', label: 'Orange Money', icon: '📱' },
  { id: 'mtn_momo', label: 'MTN MoMo', icon: '📱' },
  { id: 'especes', label: 'Espèces', icon: '💵' },
];

const PAIEMENT_STATUT = {
  en_attente: { label: 'En attente', tone: 'orange' },
  reussi: { label: 'Confirmé', tone: 'green' },
  echoue: { label: 'Échoué', tone: 'red' },
  expire: { label: 'Expiré', tone: 'slate' },
};

const MOYEN_LABEL = { orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', especes: 'Espèces' };

export default function Portefeuille() {
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const isClient = user?.role === 'client';
  const [data, setData] = useState(null);
  const [paiements, setPaiements] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [montant, setMontant] = useState('');
  const [moyen, setMoyen] = useState('orange_money');
  const [numero, setNumero] = useState(user?.telephone || '');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingRef, setPendingRef] = useState(null);
  const [pendingUrl, setPendingUrl] = useState(null);
  const pollRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [d, p] = await Promise.all([
        api('/portefeuille?page=1'),
        api('/portefeuille/paiements'),
      ]);
      setData(d);
      setPaiements(p.paiements || []);
      setPage(1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const d = await api(`/portefeuille?page=${next}`);
      setData((prev) => ({
        ...d,
        transactions: [...(prev?.transactions || []), ...d.transactions],
      }));
      setPage(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    load();
    return () => clearInterval(pollRef.current);
  }, [load]);

  // Sonde le statut RÉEL du paiement auprès du prestataire (le serveur
  // interroge Orange Money / MTN MoMo via CinetPay) jusqu'à confirmation.
  const verifierPaiement = async (reference) => {
    try {
      const r = await api(`/portefeuille/paiements/${encodeURIComponent(reference)}/verifier`);
      await refreshUser?.();
      return r?.paiement?.statut || 'en_attente';
    } catch {
      return 'en_attente';
    }
  };

  const stopWatch = async () => {
    clearInterval(pollRef.current);
    setPendingRef(null);
    setPendingUrl(null);
    await load();
    await refreshUser?.();
  };

  const watchPaiement = (reference, paymentUrl) => {
    setPendingRef(reference);
    setPendingUrl(paymentUrl || null);
    clearInterval(pollRef.current);
    let tries = 0;
    pollRef.current = setInterval(async () => {
      tries += 1;
      const statut = await verifierPaiement(reference);
      if (statut !== 'en_attente' || tries >= 60) {
        await stopWatch();
      }
    }, 5000);
  };

  const action = isClient ? 'recharger' : 'retrait';
  const montantNum = Number(montant);
  const valide = Number.isInteger(montantNum) && montantNum > 0;
  const besoinNumero = moyen !== 'especes';

  const doAction = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api(`/portefeuille/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          montant: montantNum,
          moyen,
          numero: besoinNumero ? numero : undefined,
        }),
      });
      setConfirm(false);
      setMontant('');
      if (res?.statut === 'en_attente' && res?.reference) {
        // Paiement réel : le client règle sur la page du prestataire, son
        // portefeuille Mobile Money est débité là-bas, et le solde n'est
        // crédité qu'après confirmation vérifiée (webhook ou sondage).
        watchPaiement(res.reference, res.payment_url);
      } else {
        await load();
        await refreshUser?.();
        toast(isClient ? 'Portefeuille rechargé.' : 'Retrait demandé — traitement en cours.');
      }
    } catch (e) {
      setError(e.message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader
        kicker="Paiement sécurisé"
        title="Mon portefeuille"
        description="Rechargez, suivez vos fonds bloqués et vos paiements."
      />

      <ErrorBanner>{error}</ErrorBanner>

      {pendingRef && (
        <div className="mb-4 rounded-xl border border-orange-200 bg-orange-50 dark:bg-orange-500/10 px-4 py-3 text-sm font-medium text-orange-700 dark:text-orange-400">
          <p className="flex items-center gap-2">
            <Icon name="clock" size={16} /> Paiement {pendingRef} en attente de confirmation Mobile Money…
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {pendingUrl && (
              <a
                href={pendingUrl}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Icon name="wallet" size={14} /> Payer maintenant (Orange Money / MTN MoMo)
              </a>
            )}
            <button
              type="button"
              onClick={() => verifierPaiement(pendingRef).then((s) => s !== 'en_attente' && stopWatch())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 px-3 py-1.5 text-xs font-bold text-orange-700 dark:text-orange-400 hover:bg-orange-100"
            >
              J'ai payé — vérifier
            </button>
          </div>
        </div>
      )}

      {/* Solde */}
      <div className="noise relative mb-6 overflow-hidden rounded-2xl bg-primary p-6 text-white shadow-lift sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 animate-mesh rounded-full bg-orange-500/25 blur-3xl" aria-hidden />
        <div className="relative">
          <p className="tech-label text-orange-200">Solde disponible</p>
          <p className="mt-1 font-mono text-4xl font-extrabold tracking-tight">
            {loading ? '—' : formatFCFA(data?.solde)}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-300">
            <Icon name="shield" size={15} className="text-emerald-300" />
            {isClient
              ? 'Les budgets sont bloqués à la publication, libérés après validation.'
              : 'Vos gains sont crédités après validation de la tâche par le client.'}
          </p>
        </div>
      </div>

      {/* Action */}
      <Card className="mb-6 p-5">
        <h2 className="mb-3 font-display text-base font-bold text-slate-900 dark:text-slate-100">
          {isClient ? 'Recharger mon portefeuille' : 'Demander un retrait'}
        </h2>

        {/* Moyen de paiement */}
        <div className="mb-3 grid grid-cols-3 gap-2">
          {MOYENS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMoyen(m.id)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all ${
                moyen === m.id
                  ? 'border-orange-500 bg-orange-50 text-orange-700'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="number"
            min={isClient ? 500 : 1000}
            step={500}
            inputMode="numeric"
            value={montant}
            onChange={(e) => setMontant(e.target.value)}
            placeholder="Montant en FCFA"
            className="input flex-1 font-mono"
          />
          {besoinNumero && (
            <input
              type="tel"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              placeholder="Numéro Mobile Money (6XXXXXXXX)"
              className="input flex-1 font-mono"
            />
          )}
          <Button
            variant="accent"
            size="md"
            disabled={!valide || (besoinNumero && !numero.trim())}
            onClick={() => setConfirm(true)}
          >
            <Icon name={isClient ? 'plus' : 'wallet'} size={18} />
            {isClient ? 'Recharger' : 'Retirer'}
          </Button>
        </div>
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          {isClient
            ? 'Le montant est réellement débité de votre compte Orange Money ou MTN MoMo : vous validez le paiement sur la page sécurisée du prestataire, et le solde est crédité seulement après confirmation.'
            : 'Le retrait est envoyé sur votre numéro Mobile Money après confirmation du prestataire.'}
        </p>
      </Card>

      {/* Paiements Mobile Money récents */}
      {paiements.length > 0 && (
        <Card className="mb-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Paiements Mobile Money</h2>
          </div>
          <ul className="divide-y divide-slate-100">
            {paiements.slice(0, 5).map((p) => {
              const st = PAIEMENT_STATUT[p.statut] || PAIEMENT_STATUT.en_attente;
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {p.type === 'recharge' ? 'Recharge' : 'Retrait'} · {MOYEN_LABEL[p.moyen] || p.moyen}
                    </p>
                    <p className="font-mono text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {p.date_creation}{p.numero ? ` · ${p.numero}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200">{formatFCFA(p.montant)}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Historique */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Historique</h2>
          <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{data?.total ?? 0} opération(s)</span>
        </div>
        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (data?.transactions?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300">
              <Icon name="inbox" size={26} />
            </span>
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune opération pour le moment.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.transactions.map((t) => {
              const meta = TRANSACTION[t.type] || { label: t.type, tone: 'slate', sign: 1 };
              const signe = meta.sign >= 0 ? '+' : '−';
              const couleur = meta.sign >= 0 ? 'text-emerald-600' : 'text-slate-700';
              return (
                <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{meta.label}</p>
                    <p className="font-mono text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {t.date_creation}
                      {t.reference ? ` · ${t.reference}` : ''}
                    </p>
                  </div>
                  <span className={`shrink-0 font-mono text-sm font-bold ${couleur}`}>
                    {signe} {formatFCFA(t.montant)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {!loading && (data?.transactions?.length ?? 0) < (data?.total ?? 0) && (
          <div className="border-t border-slate-100 p-4 text-center">
            <Button variant="secondary" size="sm" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Chargement…' : 'Charger plus'}
            </Button>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirm}
        title={isClient ? 'Confirmer la recharge' : 'Confirmer le retrait'}
        message={`${isClient ? 'Recharger' : 'Retirer'} ${formatFCFA(montantNum)} via ${MOYEN_LABEL[moyen]}${besoinNumero ? ` sur ${numero}` : ''} ?`}
        confirmLabel={isClient ? 'Recharger' : 'Retirer'}
        loading={busy}
        onConfirm={doAction}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
