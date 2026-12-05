const tones = {
  green: 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20',
  orange: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20',
  blue: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-600/20',
  red: 'bg-red-50 text-red-600 ring-1 ring-inset ring-red-600/20',
  slate: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/15',
  violet: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20',
};

export default function Badge({ tone = 'slate', dot = false, className = '', children }) {
  return (
    <span className={`badge ${tones[tone] || tones.slate} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}