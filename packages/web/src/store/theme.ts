import { flushSync } from 'react-dom';
import { create } from 'zustand';

/**
 * Light or dark. `index.html` decides before the page is drawn (the saved choice, else what the computer
 * uses) and writes it on <html data-theme>; the colours themselves are in `index.css`.
 */
export type Theme = 'light' | 'dark';

const KEY = 'cuespec.theme'; // also read in index.html

const show = (theme: Theme): void => {
  document.documentElement.dataset.theme = theme;
  useTheme.setState({ theme });
};

export const useTheme = create<{ theme: Theme }>(() => ({
  theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
}));

export function switchTheme(): void {
  const next: Theme = useTheme.getState().theme === 'dark' ? 'light' : 'dark';
  // the browser blends the old page into the new one, so everything changes together, in both directions
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ('startViewTransition' in document && !calm) document.startViewTransition(() => flushSync(() => show(next)));
  else show(next);
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // a browser that stores nothing follows the computer again next time
  }
}

/** Until someone chooses here, the canvas follows the computer, also when that changes later. */
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  try {
    if (localStorage.getItem(KEY)) return;
  } catch {
    // nothing stored: follow
  }
  show(e.matches ? 'dark' : 'light');
});
