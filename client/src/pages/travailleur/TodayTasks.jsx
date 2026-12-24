import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import TaskCard from '../../components/TaskCard';
import TaskMap from '../../components/TaskMap';
import { formatDistance } from '../../geo';
import { EmptyState, ErrorBanner, PageHeader, Icon, SkeletonList, Badge, Button } from '../../components/ui';

const CATEGORIES = [
  'Ménage', 'Plomberie', 'Électricité', 'Jardinage', 'Maçonnerie',
  'Livraison', 'Informatique', 'Couture', 'Mécanique', 'Baby-sitting',
];
const QUARTIERS = ['Biteng', 'Odza', 'Mvog-Mbi', 'Mvog-Ada', 'Nlongkak', 'Bastos', 'Emana', 'Etoudi', 'Nkolbisson', 'Melen'];

export default function TodayTasks() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [taches, setTaches] = useState([]);
  const [filters, setFilters] = useState({ categorie: '', quartier: '', budgetMax: '', q: '', date: '', presDeMoi: false, tri: '' });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const PAGE_SIZE = 24;
  const [searchInput, setSearchInput] = useState('');
  const [showMap, setShowMap] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [geoBusy, setGeoBusy] = useState(false);

  const hasPosition = user?.latitude != null && user?.longitude != null;

  const buildParams = useCallback((p) => {
    const params = new URLSearchParams();
    if (filters.categorie) params.set('categorie', filters.categorie);
    if (filters.quartier) params.set('quartier', filters.quartier);
    if (filters.budgetMax) params.set('budgetMax', filters.budgetMax);
    if (filters.q) params.set('q', filters.q);
    if (filters.date) params.set('date', filters.date);
    if (filters.presDeMoi && hasPosition) params.set('pres_de_moi', '1');
    if (filters.tri === 'distance' && hasPosition) params.set('tri', 'distance');
    params.set('page', p);
    params.set('pageSize', PAGE_SIZE);
    return params;
  }, [filters, hasPosition]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api(`/taches?${buildParams(1).toString()}`);
      setTaches(Array.isArray(rows) ? rows : []);
      setPage(1);
      setHasMore(Array.isArray(rows) && rows.length === PAGE_SIZE);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  const loadMore = async () => {
    const next = page + 1;
    setLoading(true);
    try {
      const rows = await api(`/taches?${buildParams(next).toString()}`);
      const list = Array.isArray(rows) ? rows : [];
      setTaches((prev) => [...prev, ...list]);
      setPage(next);
      setHasMore(list.length === PAGE_SIZE);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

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
            body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          });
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

  const withCoords = taches.filter((t) => t.latitude != null && t.longitude != null);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader
        kicker="Tableau de bord"
        title="Tâches du Jour"
        description="Repère une mission près de toi et postule en un clic."
        action={
          hasPosition ? (
            <Badge tone="blue" dot>
              <Icon name="pin" size={13} /> Position partagée
            </Badge>
          ) : (
            <button onClick={sharePosition} disabled={geoBusy} className="btn btn-secondary btn-sm">
              <Icon name="pin" size={16} /> {geoBusy ? 'Localisation…' : 'Partager ma position'}
            </button>
          )
        }
      />

      <ErrorBanner>{error}</ErrorBanner>

      {/* Recherche texte */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: searchInput.trim() }));
        }}
        className="relative mb-4"
      >
        <Icon name="search" size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Rechercher une tâche, un métier, un lieu…"
          className="input w-full pl-11"
          aria-label="Rechercher une tâche"
        />
      </form>

      {/* Barre de filtres */}
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Catégorie</label>
          <select value={filters.categorie} onChange={(e) => setFilters({ ...filters, categorie: e.target.value })} className="input">
            <option value="">Toutes</option>
            {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Quartier</label>
          <select value={filters.quartier} onChange={(e) => setFilters({ ...filters, quartier: e.target.value })} className="input">
            <option value="">Tous</option>
            {QUARTIERS.map((q) => (<option key={q}>{q}</option>))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Budget max</label>
          <input type="number" min="0" step="500" value={filters.budgetMax} onChange={(e) => setFilters({ ...filters, budgetMax: e.target.value })} placeholder="Sans limite" className="input font-mono" />
        </div>
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Date</label>
          <select value={filters.date} onChange={(e) => setFilters({ ...filters, date: e.target.value })} className="input">
            <option value="">Toutes</option>
            <option value="aujourdhui">Aujourd'hui</option>
            <option value="demain">Demain</option>
          </select>
        </div>
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Tri</label>
          <select value={filters.tri} onChange={(e) => setFilters({ ...filters, tri: e.target.value })} className="input" disabled={!hasPosition}>
            <option value="">Par date</option>
            <option value="distance">Plus proches</option>
          </select>
        </div>
        <div className="flex items-end">
          <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${filters.presDeMoi && hasPosition ? 'border-brand-500 bg-brand-50 font-medium text-brand-700' : 'border-slate-200 text-slate-600'} ${!hasPosition ? 'opacity-50' : ''}`}>
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={filters.presDeMoi} disabled={!hasPosition} onChange={(e) => setFilters({ ...filters, presDeMoi: e.target.checked })} />
            Près de moi (20 km)
          </label>
        </div>
      </div>

      {/* Carte */}
      {(withCoords.length > 0 || hasPosition) && (
        <div className="card mb-6 overflow-hidden">
          <button
            onClick={() => setShowMap((s) => !s)}
            className="flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-slate-800 dark:text-slate-200"
          >
            <span className="flex items-center gap-2">
              <Icon name="pin" size={16} className="text-orange-500" />
              Carte des tâches ({withCoords.length} géolocalisée{withCoords.length > 1 ? 's' : ''})
            </span>
            <Icon name="chevron-down" size={16} className={`transition-transform ${showMap ? 'rotate-180' : ''}`} />
          </button>
          {showMap && (
            <div className="px-4 pb-4">
              <TaskMap
                taches={withCoords}
                userLat={user?.latitude}
                userLng={user?.longitude}
                onSelect={(id) => navigate(`/travailleur/taches/${id}`)}
              />
            </div>
          )}
        </div>
      )}

      {loading ? (
        <SkeletonList count={6} />
      ) : taches.length === 0 ? (
        <EmptyState
          icon={<Icon name="search" size={26} />}
          title="Aucune tâche trouvée"
          description="Essaie d'élargir tes filtres ou reviens plus tard."
        />
      ) : (
        <>
          <p className="mb-4 font-mono text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {taches.length} tâche{taches.length > 1 ? 's' : ''} disponible{taches.length > 1 ? 's' : ''}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {taches.map((t) => (
              <TaskCard key={t.id} tache={t} />
            ))}
          </div>
          {hasMore && (
            <div className="mt-6 text-center">
              <Button variant="secondary" onClick={loadMore} disabled={loading}>
                Voir plus de tâches
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
