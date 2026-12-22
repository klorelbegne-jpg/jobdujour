import { LOGO, SLOGAN } from '../brand';

export default function Splash({ leaving = false }) {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white dark:bg-ink-800 transition-opacity duration-500 ${
        leaving ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-label="Chargement de Job du Jour"
    >
      <div className="flex flex-1 flex-col items-center justify-center">
        <img
          src={LOGO}
          alt="Job du Jour"
          className="h-44 w-44 animate-scale-in object-contain drop-shadow-sm sm:h-52 sm:w-52"
          draggable="false"
        />
        <div className="mt-8 h-1 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-ink-700">
          <div className="h-full w-1/2 animate-shimmer rounded-full bg-gradient-to-r from-brand-900 to-orange-500" />
        </div>
      </div>

      <p className="pb-16 text-center font-display text-lg font-semibold text-slate-700 dark:text-slate-300">
        {SLOGAN}
      </p>
    </div>
  );
}