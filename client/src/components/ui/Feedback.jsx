import Icon from './Icon';

export function Spinner({ label = 'Chargement…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-500 dark:text-slate-400">
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-slate-200 dark:border-ink-700 border-t-orange-500" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300">
        {typeof icon === 'string' ? icon : icon || <Icon name="file" size={28} />}
      </div>
      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ children }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-400 ring-1 ring-inset ring-red-600/15"
    >
      <span className="mt-0.5 text-red-500" aria-hidden>
        <Icon name="alert" size={18} />
      </span>
      <span>{children}</span>
    </div>
  );
}