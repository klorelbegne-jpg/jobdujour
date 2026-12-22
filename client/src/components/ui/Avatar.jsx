import { mediaUrl } from '../../api';

const sizes = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-xl',
};

export default function Avatar({ name = '', src = '', size = 'md', className = '' }) {
  const initials = (name || '?')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-800 dark:text-brand-300 ${sizes[size]} ${className}`}
    >
      {src ? (
        <img src={mediaUrl(src)} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}