import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { LOGO, SLOGAN } from '../brand';
import { Button, Field, ErrorBanner, Icon } from '../components/ui';

const QUARTIERS = ['Biteng', 'Odza', 'Mvog-Mbi', 'Mvog-Ada', 'Nlongkak', 'Bastos', 'Emana', 'Etoudi', 'Nkolbisson', 'Melen'];
const MOTS_DE_PASSE_BLOQUES = new Set([
  '123456', '12345678', 'password', 'pass123', 'qwerty', 'azerty',
  '111111', '000000', 'motdepasse', 'abcdef', '123456789',
]);


// Force du mot de passe : 0-4 (longueur, casse, chiffre, symbole).
function forceMotDePasse(pw) {
  if (!pw) return { score: 0, label: '', couleur: 'bg-slate-200 dark:bg-ink-600' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  score = Math.min(4, score);
  const meta = [
    { label: 'Très faible', couleur: 'bg-red-500' },
    { label: 'Faible', couleur: 'bg-orange-500' },
    { label: 'Moyen', couleur: 'bg-yellow-500' },
    { label: 'Bon', couleur: 'bg-lime-500' },
    { label: 'Excellent', couleur: 'bg-emerald-500' },
  ][score];
  return { score, ...meta };
}

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('client');
  const [form, setForm] = useState({
    nom: '',
    prenom: '',
    telephone: '',
    ville: 'Yaoundé',
    quartier: 'Mvog-Mbi',
    mot_de_passe: '',
  });
  const [allCompetences, setAllCompetences] = useState([]);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const force = forceMotDePasse(form.mot_de_passe);

  useEffect(() => {
    api('/competences').then(setAllCompetences).catch(() => {});
  }, []);

  const toggleComp = (nom) =>
    setSelected((prev) => (prev.includes(nom) ? prev.filter((c) => c !== nom) : [...prev, nom]));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.mot_de_passe.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (MOTS_DE_PASSE_BLOQUES.has(form.mot_de_passe.toLowerCase())) {
      setError('Ce mot de passe est trop courant. Choisis-en un plus sûr.');
      return;
    }
    setLoading(true);
    try {
      const user = await register({
        ...form,
        role,
        competences: role === 'travailleur' ? selected : [],
      });
      navigate(user.role === 'client' ? '/client/poster' : '/travailleur/taches');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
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
            Création de compte
          </span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">Inscription</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Rejoins Job du Jour en moins d'une minute.</p>
      </div>

      <div className="card p-6 sm:p-8">
        <ErrorBanner>{error}</ErrorBanner>

        {/* Choix du rôle */}
        <div className="mb-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setRole('client')}
            className={`rounded-2xl border-2 p-4 text-left transition-all ${
              role === 'client'
                ? 'border-brand-900 bg-brand-50 shadow-card'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="mb-1 text-brand-700 dark:text-brand-300">
              <Icon name="tool" size={22} />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Je suis client</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Je publie des tâches</div>
          </button>
          <button
            type="button"
            onClick={() => setRole('travailleur')}
            className={`rounded-2xl border-2 p-4 text-left transition-all ${
              role === 'travailleur'
                ? 'border-orange-500 bg-orange-50 shadow-card'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="mb-1 text-orange-600 dark:text-orange-400">
              <Icon name="award" size={22} />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Je cherche du travail</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Je postule aux tâches</div>
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom *" htmlFor="nom">
              <input
                id="nom"
                name="nom"
                autoComplete="family-name"
                required
                maxLength={50}
                value={form.nom}
                onChange={(e) => setForm({ ...form, nom: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Prénom *" htmlFor="prenom">
              <input
                id="prenom"
                name="prenom"
                autoComplete="given-name"
                required
                maxLength={50}
                value={form.prenom}
                onChange={(e) => setForm({ ...form, prenom: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Téléphone *" htmlFor="telephone">
              <input
                id="telephone"
                name="telephone"
                type="tel"
                autoComplete="tel"
                required
                pattern="6[0-9]{8}"
                title="Format : 6XXXXXXXX (9 chiffres)"
                value={form.telephone}
                onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                placeholder="6XXXXXXXX"
                className="input"
              />
            </Field>
            <Field label="Ville" htmlFor="ville">
              <input
                id="ville"
                value={form.ville}
                onChange={(e) => setForm({ ...form, ville: e.target.value })}
                className="input"
              />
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
            <Field label="Mot de passe *" htmlFor="mot_de_passe" hint="8 caractères minimum, évite les mots de passe courants.">
              <input
                id="mot_de_passe"
                name="mot_de_passe"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={form.mot_de_passe}
                onChange={(e) => setForm({ ...form, mot_de_passe: e.target.value })}
                className="input"
                aria-describedby="mdp-force"
              />
              {form.mot_de_passe && (
                <div id="mdp-force" className="mt-2">
                  <div className="flex gap-1" role="img" aria-label={`Force : ${force.label}`}>
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${i < force.score ? force.couleur : 'bg-slate-200 dark:bg-ink-600'}`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Mot de passe : <span className="font-bold">{force.label}</span>
                    {MOTS_DE_PASSE_BLOQUES.has(form.mot_de_passe.toLowerCase()) && (
                      <span className="ml-2 font-bold text-red-600 dark:text-red-400">— trop courant, choisis-en un autre</span>
                    )}
                  </p>
                </div>
              )}
            </Field>
          </div>

          {role === 'travailleur' && (
            <Field label="Tes compétences" hint="Coche toutes celles qui correspondent à ton savoir-faire.">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {allCompetences.map((c) => {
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
                        onChange={() => toggleComp(c.nom)}
                        className="h-4 w-4 accent-orange-500"
                      />
                      {c.nom}
                    </label>
                  );
                })}
              </div>
            </Field>
          )}

          <Button type="submit" variant="accent" size="lg" className="w-full" disabled={loading}>
            {loading ? 'Création…' : "S'inscrire"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Déjà un compte ?{' '}
          <Link to="/connexion" className="font-semibold text-orange-600 dark:text-orange-400 hover:underline">
            Connexion
          </Link>
        </p>
      </div>
    </div>
  );
}