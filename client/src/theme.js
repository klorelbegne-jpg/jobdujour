// Dark mode : classe 'dark' sur <html>, persistée dans localStorage.
const KEY = 'jdj-theme';

export function getTheme() {
  return localStorage.getItem(KEY) || 'light';
}

export function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem(KEY, theme);
}

export function toggleTheme() {
  applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

// Appliqué avant le premier rendu pour éviter le flash clair/sombre.
export function initTheme() {
  const saved = getTheme();
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved === 'light' || saved === 'dark' ? saved : prefersDark ? 'dark' : 'light');
}
