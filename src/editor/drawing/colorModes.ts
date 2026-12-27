/** Every picture that depends on it is there for both, and pages show the one that fits. */
export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

/** What a picture is called in a mode, without the ending of the file. */
export const nameIn = (mode: Mode, name: string): string => (mode === 'light' ? name : `${name}-dark`);

/**
 * Classes for one of two pictures. A browser doesn't load the other one, as long as it is lazy. The style sheet has to decide
 * this: in an <img>, an SVG file can ask for the mode itself, but Safari before the end of 2026 answers with that of the system,
 * also if someone has chosen the other one for the page.
 */
export const SHOWN_IN = { light: 'block dark:hidden', dark: 'hidden dark:block' } as const;
