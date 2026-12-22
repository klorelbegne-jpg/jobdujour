import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, getToken } from '../api';

// Cloche de notifications : badge du nombre de non lues, polling léger
// toutes les 60 s (et au retour sur l'onglet).
export default function NotificationBell() {
  const [nonLues, setNonLues] = useState(0);

  useEffect(() => {
    if (!getToken()) return undefined;
    let actif = true;
    const charger = async () => {
      try {
        const data = await api('/notifications');
        if (actif) setNonLues(data.non_lues || 0);
      } catch {
        /* silencieux : la cloche ne doit jamais casser la page */
      }
    };
    charger();
    const t = setInterval(charger, 60_000);
    const onFocus = () => charger();
    window.addEventListener('focus', onFocus);
    return () => {
      actif = false;
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return (
    <Link
      to="/notifications"
      title={nonLues > 0 ? `${nonLues} notification${nonLues > 1 ? 's' : ''} non lue${nonLues > 1 ? 's' : ''}` : 'Notifications'}
      aria-label="Notifications"
      className="relative flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
    >
      <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
        notifications
      </span>
      {nonLues > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-bold text-on-secondary">
          {nonLues > 99 ? '99+' : nonLues}
        </span>
      )}
    </Link>
  );
}
