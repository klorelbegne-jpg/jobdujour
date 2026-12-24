import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Icon from './Icon';

const ToastCtx = createContext(null);

const ICONES = { succes: 'check-circle', erreur: 'alert', info: 'sparkles' };
const STYLES = {
  succes: 'bg-ink-900 text-white dark:bg-slate-100 dark:text-ink-900',
  erreur: 'bg-red-600 text-white',
  info: 'bg-brand-600 text-white',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message, type = 'succes') => {
      const id = ++seq.current;
      setToasts((ts) => [...ts.slice(-3), { id, message, type }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss]
  );

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex flex-col items-center gap-2 px-4 sm:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`toast-in pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl ring-1 ring-black/10 ${STYLES[t.type] || STYLES.info}`}
          >
            <Icon name={ICONES[t.type] || 'sparkles'} size={17} />
            <span>{t.message}</span>
            <button
              onClick={() => dismiss(t.id)}
              className="ml-1 opacity-60 hover:opacity-100"
              aria-label="Fermer"
            >
              <Icon name="x" size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) return () => {};
  return ctx;
}
