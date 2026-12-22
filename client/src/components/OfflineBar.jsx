import { useEffect, useState } from 'react';
import { useOnline } from '../useOnline';

// Bandeau discret en haut de page quand la connexion est perdue.
export default function OfflineBar() {
  const { online, wasOffline } = useOnline();
  if (online || !wasOffline) return null;
  return (
    <div className="sticky top-16 z-30 flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-amber-950">
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">wifi_off</span>
      Mode hors ligne — les missions en cache restent visibles, les actions nécessitent la connexion.
    </div>
  );
}
