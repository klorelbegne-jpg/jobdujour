export default function PageHeader({ kicker, title, description, action }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {kicker && (
          <div className="mb-2 flex items-center gap-2">
            <span className="h-px w-6 bg-orange-400" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-orange-600 dark:text-orange-400">
              {kicker}
            </span>
          </div>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}