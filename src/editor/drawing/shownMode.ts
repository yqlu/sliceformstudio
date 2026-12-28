import type { Mode } from './colorModes.ts';

/** The mode that the page is in right now. theme.css decides it by the same things. */
export function shownMode(): Mode {
  const { appearance } = document.documentElement.dataset;
  const isDark =
    appearance === 'dark' || (appearance !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  return isDark && CSS.supports('color', 'light-dark(red, red)') ? 'dark' : 'light';
}
