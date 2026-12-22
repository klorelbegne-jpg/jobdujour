import { useEffect, useState } from 'react';
import { useOnline } from '../useOnline';
import { LOGO } from '../brand';

const KEY = 'jdj-install-dismissed';

// Bannière "Installer l'app" : utilise beforeinstallprompt quand dispo
// (Chrome/Edge/Android), affiche la manip iOS manuellement sinon.
export default function InstallPrompt() {
  const { online } = useOnline();
  const [deferred, setDeferred] = useState(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(KEY)) return;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (standalone) return;

    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    // iOS Safari ne déclenche jamais beforeinstallprompt.
    const isiOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isSafari = /safari/i.test(navigator.userAgent) && !/chrome|crios|fxios/i.test(navigator.userAgent);
    if (isiOS && isSafari) setIosHint(true);

    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  // n'affiche la bannière iOS qu'au 2e chargement (pas agressif au 1er)
  useEffect(() => {
    if (!iosHint) return;
    const n = Number(localStorage.getItem('jdj-visit') || 0) + 1;
    localStorage.setItem('jdj-visit', String(n));
    if (n >= 2) setVisible(true);
  }, [iosHint]);

  if (!visible || !online) return null;

  const dismiss = () => {
    localStorage.setItem(KEY, '1');
    setVisible(false);
  };

  const install = async () => {
    if (deferred) {
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      setDeferred(null);
      setVisible(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-4 sm:left-auto sm:right-4 sm:max-w-sm">
      <div className="card flex items-center gap-3 p-3 shadow-lift">
        <img src={LOGO} alt="" className="h-11 w-11 rounded-xl object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-on-surface dark:text-slate-100">Installer Job du Jour</p>
          <p className="text-xs text-on-surface-variant dark:text-slate-400">
            {deferred
              ? 'Accès rapide depuis ton écran d’accueil, même hors ligne.'
              : 'Sur iPhone : touche Partager puis « Sur l’écran d’accueil ».'}
          </p>
        </div>
        {deferred ? (
          <button onClick={install} className="btn btn-primary btn-sm shrink-0">
            Installer
          </button>
        ) : (
          <button onClick={dismiss} className="btn btn-ghost btn-sm shrink-0">
            OK
          </button>
        )}
        {deferred && (
          <button onClick={dismiss} aria-label="Fermer" className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        )}
      </div>
    </div>
  );
}
