import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getTheme, toggleTheme } from '../theme';
import { LOGO } from '../brand';
import { formatFCFA } from '../format';
import Avatar from './ui/Avatar';
import Icon from './ui/Icon';
import NotificationBell from './NotificationBell';

// Header style Stitch : fond clair, flouté, bordure fine, logo + actions.
export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dark, setDark] = useState(() => getTheme() === 'dark');
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const navLinkCls = ({ isActive }) =>
    `rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
      isActive ? 'bg-primary-container text-primary' : 'text-on-surface-variant hover:text-on-surface'
    }`;

  return (
    <header className={`sticky top-0 z-40 border-b bg-surface-container-lowest/95 dark:bg-ink-800/95 backdrop-blur-md transition-shadow duration-300 ${
      scrolled ? 'border-outline-variant/60 dark:border-ink-600 shadow-[0_4px_24px_rgba(15,23,42,0.08)]' : 'border-transparent'
    }`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Job du Jour — accueil">
          <img
            src={LOGO}
            alt="Job du Jour"
            className="h-10 w-10 rounded-xl object-cover shadow-sm"
            draggable="false"
          />
          <span className="hidden font-headline text-title-lg font-bold text-on-surface dark:text-slate-100 sm:inline">
            Job du Jour
          </span>
        </Link>

        {/* Liens de navigation desktop */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Navigation principale">
          <NavLink to="/" end className={navLinkCls}>
            Accueil
          </NavLink>
          {user?.role === 'client' && (
            <NavLink to="/client/tableau" className={navLinkCls}>
              Mes tâches
            </NavLink>
          )}
          {user?.role === 'travailleur' && (
            <>
              <NavLink to="/travailleur/taches" className={navLinkCls}>
                Tâches du jour
              </NavLink>
              <NavLink to="/travailleur/candidatures" className={navLinkCls}>
                Candidatures
              </NavLink>
              <NavLink to="/travailleur/profil" className={navLinkCls}>
                Profil
              </NavLink>
            </>
          )}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={navLinkCls}>
              Administration
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              toggleTheme();
              setDark(getTheme() === 'dark');
            }}
            title={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant dark:text-slate-400 transition-colors hover:bg-surface-container dark:hover:bg-ink-700 hover:text-on-surface dark:hover:text-slate-100"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              {dark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          {!user ? (
            <>
              <Link
                to="/connexion"
                className="hidden rounded-full px-3 py-2 text-sm font-semibold text-on-surface-variant dark:text-slate-400 transition-colors hover:text-on-surface dark:hover:text-slate-100 sm:inline"
              >
                Connexion
              </Link>
              <Link
                to="/inscription"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-on-secondary shadow-sm transition-all hover:opacity-90 active:scale-[0.98]"
              >
                <Icon name="plus" size={16} strokeWidth={2.5} />
                S'inscrire
              </Link>
            </>
          ) : (
            <>
              <NotificationBell />
              {user.role === 'client' && (
                <Link
                  to="/client/poster"
                  className="hidden min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-on-secondary shadow-sm transition-all hover:opacity-90 active:scale-[0.98] md:inline-flex"
                >
                  <Icon name="plus" size={16} strokeWidth={2.5} />
                  Publier
                </Link>
              )}

              {(user.role === 'client' || user.role === 'travailleur') && (
                <Link
                  to="/portefeuille"
                  title="Mon portefeuille"
                  className="flex items-center gap-1.5 rounded-full bg-surface-container dark:bg-ink-700 px-3 py-1.5 text-sm font-semibold text-primary dark:text-brand-300 transition-colors hover:bg-surface-container-high dark:hover:bg-ink-700"
                >
                  <Icon name="wallet" size={16} className="text-secondary" />
                  {formatFCFA(user.solde)}
                </Link>
              )}

              <div className="ml-1 flex items-center gap-2 border-l border-outline-variant/70 dark:border-ink-600/70 pl-2">
                <Avatar
                  name={`${user.prenom} ${user.nom}`}
                  src={user.photo}
                  size="sm"
                  className="ring-2 ring-outline-variant/40"
                />
                <button
                  onClick={handleLogout}
                  title="Déconnexion"
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-on-surface-variant dark:text-slate-400 transition-colors hover:bg-surface-container dark:hover:bg-ink-700 hover:text-on-surface dark:hover:text-slate-100"
                >
                  <Icon name="logout" size={16} />
                  <span className="hidden md:inline">Déconnexion</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
