import Icon from './Icon';

const tones = {
  blue: 'bg-brand-50 text-brand-700',
  orange: 'bg-orange-50 text-orange-600',
  violet: 'bg-violet-50 text-violet-700',
  green: 'bg-green-50 text-green-700',
};

export default function StatCard({ icon, label, value, tone = 'blue' }) {
  return (
    <div className="stat-card">
      <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ${tones[tone] || tones.blue}`}>
        {typeof icon === 'string' ? <Icon name={icon} size={22} /> : icon}
      </div>
      <div className="font-mono text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
        {typeof value === 'number' ? value.toLocaleString('fr-FR') : value}
      </div>
      <div className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-slate-50 dark:bg-ink-800" />
    </div>
  );
}