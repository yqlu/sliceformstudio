/** Each picture of the app is taken in both, and pages show the one that fits. */
export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

/** What the picture of a scene is called in a mode, without the ending of the file. */
export const nameIn = (mode: Mode, scene: string): string => (mode === 'light' ? scene : `${scene}-dark`);

/** Classes for one of two pictures. A browser doesn't load the other one, as long as it is lazy. */
export const SHOWN_IN = { light: 'block dark:hidden', dark: 'hidden dark:block' } as const;
