import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { useOnline } from '../useOnline';
import Icon from '../components/ui/Icon';
import { Reveal, Spotlight, Tilt, Marquee } from '../components/ui';

const STEPS = [
  {
    n: '01',
    t: 'Le client publie',
    d: "Titre, budget, quartier, date. C'est gratuit et sans frais de publication.",
    icon: 'file',
  },
  {
    n: '02',
    t: 'Le travailleur postule',
    d: 'Il repère la tâche du jour et envoie sa candidature en un clic.',
    icon: 'zap',
  },
  {
    n: '03',
    t: 'Payé le jour même',
    d: 'Mission terminée, paiement en espèces, Orange Money ou MTN MoMo.',
    icon: 'wallet',
  },
];

const SKILLS = [
  'Ménage',
  'Plomberie',
  'Électricité',
  'Jardinage',
  'Maçonnerie',
  'Livraison',
  'Informatique',
  'Couture',
  'Mécanique',
  'Baby-sitting',
];

const PREVIEW = [
  { cat: 'Plomberie', titre: 'Réparer un robinet qui fuit', quartier: 'Odza', budget: 8000, tone: 'blue' },
  { cat: 'Livraison', titre: 'Déposer un colis au centre-ville', quartier: 'Nlongkak', budget: 5000, tone: 'violet' },
  { cat: 'Ménage', titre: 'Grand ménage avant emménagement', quartier: 'Biteng', budget: 15000, tone: 'green' },
];

const toneDot = {
  blue: 'bg-brand-400',
  violet: 'bg-violet-400',
  green: 'bg-emerald-400',
  orange: 'bg-orange-400',
};

const CACHE_KEY = 'jdj-taches-cache';

export default function Home() {
  const { user } = useAuth();
  const { online } = useOnline();
  const [tachesLive, setTachesLive] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || '[]').slice(0, 6);
    } catch {
      return [];
    }
  });
  const [depuisCache, setDepuisCache] = useState(false);

  useEffect(() => {
    api('/taches/publiques')
      .then((rows) => {
        const list = Array.isArray(rows) ? rows.slice(0, 6) : [];
        setTachesLive(list);
        setDepuisCache(false);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(list));
        } catch {
          /* quota : on ignore */
        }
      })
      .catch(() => setDepuisCache(true));
  }, []);

  const clientTarget = user?.role === 'client' ? '/client/poster' : '/inscription';
  const workerTarget = user?.role === 'travailleur' ? '/travailleur/taches' : '/inscription';

  return (
    <div>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden border-b border-outline-variant/60 dark:border-ink-600/60 bg-surface dark:bg-ink-950 text-on-surface dark:text-slate-100">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-grid-light" />
          <div className="absolute -right-24 -top-28 h-96 w-96 rounded-full bg-secondary/10 blur-3xl" />
          <div className="absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
        </div>

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:py-24 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Colonne texte */}
          <div>
            <div className="mb-6 inline-flex items-center gap-3 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-4 py-1.5 shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping-slow rounded-full bg-secondary" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-secondary" />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-primary dark:text-brand-300">
                Plateforme · Yaoundé · FCFA
              </span>
            </div>

            <h1 className="text-balance font-display text-4xl font-bold leading-[1.03] tracking-tight text-on-surface dark:text-slate-100 sm:text-6xl">
              Trouve ton{' '}
              <span className="text-gradient">Job du Jour</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-on-surface-variant dark:text-slate-400">
              La plateforme des petits boulots à Yaoundé. Sans CV, sans piston — postule en un clic
              et sois payé le jour même.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-3.5 py-1.5 text-sm font-medium text-on-surface dark:text-slate-100 shadow-sm">
                <Icon name="banknote" size={14} className="text-primary dark:text-brand-300" /> Espèces
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-3.5 py-1.5 text-sm font-medium text-on-surface dark:text-slate-100 shadow-sm">
                <span className="h-2 w-2 rounded-full bg-orange-500" /> Orange Money
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-3.5 py-1.5 text-sm font-medium text-on-surface dark:text-slate-100 shadow-sm">
                <span className="h-2 w-2 rounded-full bg-yellow-400" /> MTN MoMo
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-3.5 py-1.5 text-sm font-medium text-on-surface dark:text-slate-100 shadow-sm">
                <Icon name="pin" size={14} className="text-primary dark:text-brand-300" /> 5 quartiers
              </span>
            </div>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link to={clientTarget} className="btn btn-accent btn-lg group">
                <Icon name="tool" size={18} />
                Je publie une tâche
                <Icon name="arrow-right" size={18} className="transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                to={workerTarget}
                className="btn btn-lg border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 text-primary dark:text-brand-300 hover:bg-surface-container dark:hover:bg-ink-700"
              >
                <Icon name="award" size={18} />
                Je cherche du travail
              </Link>
            </div>
          </div>

          {/* Colonne visuelle — aperçu produit flottant */}
          <div className="relative hidden h-[420px] lg:block">
            <div className="absolute left-6 top-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-on-surface-variant dark:text-slate-400 shadow-sm backdrop-blur">
              Aperçu en direct
            </div>
            {PREVIEW.map((p, i) => (
              <div
                key={p.titre}
                className="absolute w-72 animate-float"
                style={{
                  top: `${40 + i * 118}px`,
                  left: `${i * 26}px`,
                  animationDelay: `${i * 1.2}s`,
                  zIndex: 10 + i,
                }}
              >
                <Tilt max={10} className="card w-full p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface dark:text-slate-100">
                      <span className={`h-2 w-2 rounded-full ${toneDot[p.tone]}`} />
                      {p.cat}
                    </span>
                    <span className="font-mono text-sm font-bold text-secondary">
                      {p.budget.toLocaleString('fr-FR')}
                      <span className="ml-0.5 text-[9px] text-on-surface-variant dark:text-slate-400">F</span>
                    </span>
                  </div>
                  <p className="line-clamp-1 text-sm font-medium text-on-surface dark:text-slate-100">{p.titre}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-on-surface-variant dark:text-slate-400">
                    <Icon name="pin" size={12} /> {p.quartier}
                  </p>
                </Tilt>
              </div>
            ))}
            <div className="absolute bottom-0 right-0 flex items-center gap-2 rounded-full border border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800 px-4 py-2 text-xs font-semibold text-success shadow-sm">
              <Icon name="check-circle" size={15} /> Payé le jour même
            </div>
          </div>
        </div>
      </section>

      {/* ================= MARQUEE COMPÉTENCES ================= */}
      <section className="border-y border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 py-5">
        <div className="mx-auto mb-3 max-w-6xl px-4">
          <span className="tech-label">10 compétences disponibles</span>
        </div>
        <Marquee>
          {SKILLS.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-ink-700 bg-slate-50 dark:bg-ink-800 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              <Icon name="sparkles" size={14} className="text-orange-500" />
              {s}
            </span>
          ))}
        </Marquee>
      </section>

      {/* ================= COMMENT ÇA MARCHE ================= */}
      <section className="relative mx-auto max-w-6xl px-4 py-20">
        <Reveal className="mb-12 text-center">
          <div className="mb-3 flex items-center justify-center gap-2">
            <span className="h-px w-6 bg-orange-400" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange-600 dark:text-orange-400">
              Protocole
            </span>
            <span className="h-px w-6 bg-orange-400" />
          </div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl">
            Comment ça marche
          </h2>
        </Reveal>

        <div className="relative grid gap-5 sm:grid-cols-3">
          <div
            className="pointer-events-none absolute left-0 right-0 top-9 hidden h-px bg-gradient-to-r from-transparent via-slate-200 to-transparent sm:block"
            aria-hidden
          />
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 120}>
              <Spotlight className="card-hover group relative h-full overflow-hidden p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-brand text-white shadow-glow-brand">
                    <Icon name={s.icon} size={22} />
                  </div>
                  <span className="font-mono text-2xl font-black text-slate-100 transition-colors group-hover:text-orange-100">
                    {s.n}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">{s.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{s.d}</p>
              </Spotlight>
            </Reveal>
          ))}
        </div>

        {/* Bandeau de confiance animé */}
        <div className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { k: 10, l: 'compétences', icon: 'grid' },
            { k: 5, l: 'quartiers couverts', icon: 'pin' },
            { k: 0, l: 'frais de publication', icon: 'banknote' },
            { k: 1, l: 'clic pour postuler', icon: 'zap' },
          ].map((s, i) => (
            <Reveal key={s.l} delay={i * 90}>
              <div className="card-hover group relative overflow-hidden rounded-2xl p-5 text-center">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300 transition-transform group-hover:scale-110">
                  <Icon name={s.icon} size={18} />
                </div>
                <div className="font-mono text-3xl font-extrabold text-brand-900 dark:text-brand-300">
                  {s.k}
                </div>
                <div className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  {s.l}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ================= TÂCHES EN DIRECT ================= */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        {depuisCache && (
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-amber-100 dark:bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <span className="material-symbols-outlined text-[14px]">cloud_off</span>
            {!online ? 'Hors ligne — missions depuis le cache' : 'Données en cache'}
          </p>
        )}
        <Reveal className="mb-8 flex items-end justify-between">
          <div>
            <span className="tech-label">En ce moment</span>
            <h2 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Tâches disponibles à Yaoundé
            </h2>
          </div>
          <Link
            to={user?.role === 'travailleur' ? '/travailleur/taches' : '/inscription'}
            className="hidden items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300 hover:text-brand-900 dark:hover:text-brand-300 sm:inline-flex"
          >
            Voir toutes <Icon name="arrow-right" size={16} />
          </Link>
        </Reveal>
        {tachesLive.length === 0 ? (
          <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Aucune mission en cours pour le moment — reviens bientôt, de nouvelles tâches sont publiées chaque jour.
          </div>
        ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tachesLive.map((t) => {
            const expiree = !!t.date_tache && t.date_tache < new Date().toISOString().slice(0, 10);
            return (
              <Link
                key={t.id}
                to={user ? `/travailleur/taches/${t.id}` : '/inscription'}
                className={`card-hover group block p-5 ${expiree ? 'opacity-60' : ''}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 dark:bg-brand-900/50 px-2.5 py-1 text-xs font-semibold text-brand-700 dark:text-brand-300">
                    <Icon name="grid" size={12} /> {t.categorie}
                  </span>
                  <span className="flex items-center gap-2">
                    {expiree && (
                      <span className="rounded-full bg-slate-200 dark:bg-ink-600 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Expirée
                      </span>
                    )}
                    <span className="font-mono text-sm font-extrabold text-orange-600 dark:text-orange-400">
                      {Number(t.budget).toLocaleString('fr-FR')}
                      <span className="ml-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">F</span>
                    </span>
                  </span>
                </div>
                <h3 className="line-clamp-1 font-bold text-slate-900 dark:text-slate-100 group-hover:text-brand-800 dark:group-hover:text-brand-300">
                  {t.titre}
                </h3>
                <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Icon name="pin" size={13} /> {t.quartier}
                  <span className="text-slate-300">·</span>
                  <Icon name="calendar" size={13} /> {t.date_tache}
                  <span className="text-slate-300">·</span>
                  {t.heure}
                </p>
              </Link>
            );
          })}
        </div>
        )}
      </section>

      {/* ================= GARANTIES ================= */}
      <section className="border-y border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 py-16">
        <div className="mx-auto max-w-6xl px-4">
          <Reveal className="mb-10 text-center">
            <div className="mb-3 flex items-center justify-center gap-2">
              <span className="h-px w-6 bg-orange-400" />
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange-600 dark:text-orange-400">
                Vos garanties
              </span>
              <span className="h-px w-6 bg-orange-400" />
            </div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl">
              Un cadre sécurisé, du début à la fin
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-500 dark:text-slate-400">
              Chaque mission est protégée : fonds bloqués, preuves photo et médiation
              en cas de désaccord.
            </p>
          </Reveal>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: 'shield',
                t: 'Paiement séquestré',
                d: "Le budget est bloqué sur le portefeuille du client dès la publication. Le travailleur n'est payé qu'après validation.",
                tone: 'bg-brand-50 text-brand-700',
              },
              {
                icon: 'camera',
                t: 'Preuves photo obligatoires',
                d: 'Le travailleur dépose des photos du travail réalisé avant de déclarer la fin. Le client vérifie avant de payer.',
                tone: 'bg-emerald-50 text-emerald-700',
              },
              {
                icon: 'message',
                t: 'Discussion privée',
                d: 'Client et travailleur échangent en messages privés pour préciser la mission, sans exposer leurs numéros.',
                tone: 'bg-violet-50 text-violet-700',
              },
              {
                icon: 'badge',
                t: 'Litige arbitré',
                d: "En cas de désaccord, un administrateur examine les preuves et tranche : remboursement, libération ou partage.",
                tone: 'bg-orange-50 text-orange-700',
              },
            ].map((g, i) => (
              <Reveal key={g.t} delay={i * 90}>
                <Spotlight className="card-hover group h-full p-6">
                  <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl transition-transform group-hover:scale-110 ${g.tone}`}>
                    <Icon name={g.icon} size={20} />
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">{g.t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{g.d}</p>
                </Spotlight>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ================= CTA FINAL ================= */}
      <section className="mx-auto max-w-6xl px-4 pb-20">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-14 text-center text-white shadow-lift sm:px-12">
            <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60" aria-hidden />
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-secondary/30 blur-3xl"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-white/10 dark:bg-ink-800/10 blur-3xl"
              aria-hidden
            />
            <div className="relative">
              <h2 className="text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Prêt à trouver ton <span className="text-orange-300">Job du Jour</span> ?
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-primary-container">
                Rejoins les clients et travailleurs de Yaoundé. Gratuit, rapide, sans paperasse.
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Link to="/inscription" className="btn btn-accent btn-lg">
                  Créer mon compte
                  <Icon name="arrow-right" size={18} />
                </Link>
                <Link
                  to="/connexion"
                  className="btn btn-lg border border-white/25 bg-white/10 dark:bg-ink-800/10 text-white backdrop-blur hover:bg-white/20 dark:hover:bg-ink-800/20"
                >
                  J'ai déjà un compte
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}