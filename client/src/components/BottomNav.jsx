import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Navigation basse style Stitch (mobile uniquement) : Accueil, Tâches,
// Portefeuille, Profil — visible uniquement pour les utilisateurs connectés.
export default function BottomNav() {
  const { user } = useAuth();
  if (!user) return null;

  const item = (to, icon, label, end = false) => (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-on-surface-variant transition-colors hover:text-on-surface ${
          isActive ? '!text-primary' : ''
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className="material-symbols-outlined text-[24px]"
            style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            {icon}
          </span>
          <span className="font-label text-label-sm">{label}</span>
        </>
      )}
    </NavLink>
  );

  const tachesTo =
    user.role === 'client'
      ? '/client/tableau'
      : user.role === 'travailleur'
        ? '/travailleur/taches'
        : '/admin';
  const tachesLabel = user.role === 'client' ? 'Mes tâches' : user.role === 'travailleur' ? 'Missions' : 'Admin';
  const tachesIcon = user.role === 'client' ? 'assignment' : user.role === 'travailleur' ? 'work' : 'admin_panel_settings';
  // 4e entrée : action principale du rôle (pas de page profil côté client).
  const fourth =
    user.role === 'client'
      ? { to: '/client/poster', icon: 'add_circle', label: 'Publier' }
      : user.role === 'travailleur'
        ? { to: '/travailleur/profil', icon: 'person', label: 'Profil' }
        : { to: '/admin', icon: 'admin_panel_settings', label: 'Admin' };

  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed bottom-0 left-1/2 z-40 w-full max-w-6xl -translate-x-1/2 border-t border-outline-variant dark:border-ink-600 bg-surface-container-lowest/95 dark:bg-ink-800/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-4 items-center">
        <li>{item('/', 'home', 'Accueil', true)}</li>
        <li>{item(tachesTo, tachesIcon, tachesLabel)}</li>
        {(user.role === 'client' || user.role === 'travailleur') && (
          <li>{item('/portefeuille', 'account_balance_wallet', 'Portefeuille')}</li>
        )}
        <li>{item(fourth.to, fourth.icon, fourth.label)}</li>
      </ul>
    </nav>
  );
}
