const tones = {
  green: 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20 dark:bg-green-500/15 dark:text-green-400 dark:ring-green-400/20',
  orange: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20 dark:bg-orange-500/15 dark:text-orange-400 dark:ring-orange-400/20',
  blue: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-600/20 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-400/20',
  red: 'bg-red-50 text-red-600 ring-1 ring-inset ring-red-600/20 dark:bg-red-500/15 dark:text-red-400 dark:ring-red-400/20',
  slate: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/15 dark:bg-ink-700 dark:text-slate-300 dark:ring-ink-600',
  violet: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20 dark:bg-violet-500/15 dark:text-violet-400 dark:ring-violet-400/20',
};

export default function Badge({ tone = 'slate', dot = false, className = '', children }) {
  return (
    <span className={`badge ${tones[tone] || tones.slate} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
