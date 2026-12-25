import type { Session } from './harness.ts';

/** Drives the legacy app through something the bundled designs don't cover, and returns what to save. */
export type Scenario = (session: Session) => Promise<unknown>;
