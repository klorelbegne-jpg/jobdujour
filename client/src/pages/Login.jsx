import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LOGO, SLOGAN } from '../brand';
import { Button, Field, ErrorBanner, Icon } from '../components/ui';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ telephone: '', mot_de_passe: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(form.telephone, form.mot_de_passe);
      if (user.role === 'admin') navigate('/admin');
      else if (user.role === 'client') navigate('/client/tableau');
      else navigate('/travailleur/taches');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 lg:grid-cols-2 lg:items-stretch">
      {/* Panneau marque */}
      <div className="relative hidden overflow-hidden rounded-3xl bg-primary p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-grid-dark opacity-60" />
          <div className="absolute -right-16 -top-16 h-72 w-72 rounded-full bg-secondary/30 blur-3xl" />
        </div>
        <div className="relative">
          <div className="mb-6 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-accent shadow-glow">
              <Icon name="briefcase" size={18} strokeWidth={2} />
            </span>
            <span className="font-display text-lg font-bold">
              Job<span className="text-orange-400">DuJour</span>
            </span>
          </div>
          <h2 className="font-display text-3xl font-bold leading-tight">
            Le travail du jour,
            <br />
            <span className="text-gradient">à portée de clic.</span>
          </h2>
          <p className="mt-4 max-w-xs text-primary-container">
            Connecte-toi pour retrouver tes tâches, tes candidatures et tes paiements.
          </p>
        </div>
        <div className="relative mt-10 flex flex-wrap gap-2">
          <span className="chip">
            <Icon name="banknote" size={14} /> Espèces
          </span>
          <span className="chip">
            <span className="h-2 w-2 rounded-full bg-orange-500" /> Orange Money
          </span>
          <span className="chip">
            <span className="h-2 w-2 rounded-full bg-yellow-400" /> MTN MoMo
          </span>
        </div>
      </div>

      {/* Formulaire */}
      <div className="card flex flex-col justify-center p-7 sm:p-10">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src={LOGO}
            alt="Job du Jour"
            className="h-24 w-24 animate-scale-in rounded-2xl object-cover shadow-card ring-1 ring-ink-200/60 dark:ring-ink-600"
            draggable="false"
          />
          <p className="mt-2 font-display text-base font-semibold text-slate-700 dark:text-slate-300">{SLOGAN}</p>
        </div>

        <div className="mb-6">
          <div className="mb-2 flex items-center gap-2">
            <span className="h-px w-6 bg-orange-400" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange-600 dark:text-orange-400">
              Accès
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">Connexion</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Ravi de te revoir.</p>
        </div>

        <ErrorBanner>{error}</ErrorBanner>

        <form onSubmit={submit} className="space-y-4">
          <Field label="Téléphone" htmlFor="telephone">
            <input
              id="telephone"
              name="telephone"
              type="tel"
              autoComplete="tel"
              value={form.telephone}
              onChange={(e) => setForm({ ...form, telephone: e.target.value })}
              required
              placeholder="6XXXXXXXX"
              className="input"
            />
          </Field>
          <Field label="Mot de passe" htmlFor="mot_de_passe">
            <input
              id="mot_de_passe"
              name="mot_de_passe"
              type="password"
              autoComplete="current-password"
              value={form.mot_de_passe}
              onChange={(e) => setForm({ ...form, mot_de_passe: e.target.value })}
              required
              placeholder="••••••••"
              className="input"
            />
          </Field>
          <Button type="submit" variant="accent" size="lg" className="w-full" disabled={loading}>
            {loading ? 'Connexion…' : 'Se connecter'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Pas encore de compte ?{' '}
          <Link to="/inscription" className="font-semibold text-orange-600 dark:text-orange-400 hover:underline">
            S'inscrire
          </Link>
        </p>
        {/* Identifiants de démo : jamais affichés en production.
            Visible en dev (npm run dev) ou si VITE_ENABLE_DEMO=true au build. */}
        {(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO === 'true') && (
          <p className="mt-3 rounded-lg bg-surface-container dark:bg-ink-700 px-3 py-2 text-center font-mono text-[11px] text-on-surface-variant dark:text-slate-400">
            Démo : 670000010 / pass123 (client) · 670000020 / pass123 (travailleur)
          </p>
        )}
      </div>
    </div>
  );
}