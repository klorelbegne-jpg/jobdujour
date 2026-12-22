import { useEffect, useState } from 'react';

// État de connexion : true/false + "déjà vu hors ligne" pour n'afficher
// la pastille qu'après une vraie coupure (pas au démarrage sans réseau).
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      setWasOffline(false);
    };
    const off = () => {
      setOnline(false);
      setWasOffline(true);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return { online, wasOffline };
}
