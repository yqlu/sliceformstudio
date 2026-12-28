/** How the app and all pages look. "system" is as the system is set, also when that changes while a page is open. */
export const APPEARANCES = [
  { value: 'system', name: 'Same as system' },
  { value: 'light', name: 'Light' },
  { value: 'dark', name: 'Dark' },
] as const;
export type Appearance = (typeof APPEARANCES)[number]['value'];

/** In the storage of this browser. Until someone chooses, there is nothing. */
export const APPEARANCE_KEY = 'sliceform-studio/appearance';

// What counts for a page is the attribute data-appearance of its root, which style sheets see too. The script in
// Appearance.astro puts it there before anything is drawn, and again when another tab stores another choice.

/** If not, everything is light, and nobody can choose. */
export const canBeDark = (): boolean => CSS.supports('color', 'light-dark(red, red)');

export function appearanceNow(): Appearance {
  const now = document.documentElement.dataset.appearance;
  return APPEARANCES.find(({ value }) => value === now)?.value ?? 'system';
}

/** At once, and for all other tabs and later visits too. */
export function chooseAppearance(next: Appearance): void {
  document.documentElement.dataset.appearance = next;
  try {
    localStorage.setItem(APPEARANCE_KEY, next);
  } catch {
    // The browser doesn't let this page store anything. Then the choice lasts until the page is left.
  }
}

/** Also tells of choices in other tabs. Returns a function that stops it. */
export function onAppearance(tell: () => void): () => void {
  const observer = new MutationObserver(tell);
  observer.observe(document.documentElement, { attributeFilter: ['data-appearance'] });
  return () => observer.disconnect();
}
