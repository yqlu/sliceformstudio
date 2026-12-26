import { claimedDesigns } from './claims.ts';

// Copies of designs in the storage of this browser. Nothing in it ever leaves the browser. What is stored:
//
//   key    sliceform-studio/design/<id>
//   value  one line of JSON about the design, then the text of a .slfm file
//
// It is localStorage and not IndexedDB, because that writes at once. So the last change is safe, even while a tab is closed.

const PREFIX = 'sliceform-studio/design/';

/**
 * Storage has room for 5 million characters, and one of the largest designs takes 100,000. There can be more while many tabs
 * are open.
 */
const MAX_KEPT = 12;

export interface KeptDesign {
  readonly id: string;
  readonly name: string;
  /** In milliseconds, from `timeOfChange`. */
  readonly changedAt: number;
  /** Whether it was in this state when it was last saved as a file. */
  readonly isSaved: boolean;
  /** The name in the gallery of the design that it was made from. null if it wasn't. */
  readonly template: string | null;
  /** For openDesign. */
  readonly text: string;
}

/** Different from those of all other designs in this browser. */
export const newKeptId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Later than for all others, so that they stay in order if the clock was set back in between. */
export const timeOfChange = (): number =>
  Math.max(Date.now(), ...keptDesigns().map(({ changedAt }) => changedAt + 1));

/** The one that changed last comes first. */
export function keptDesigns(): readonly KeptDesign[] {
  try {
    return Object.keys(localStorage)
      .flatMap((key) => read(key) ?? [])
      .sort((a, b) => b.changedAt - a.changedAt);
  } catch {
    // The browser doesn't let this page store anything.
    return [];
  }
}

/** null if it isn't there any more. */
export function keptDesign(id: string): KeptDesign | null {
  try {
    return read(PREFIX + id);
  } catch {
    return null;
  }
}

/** False if the browser has no room left or doesn't let this page store anything. */
export function keepDesign({ id, text, ...about }: KeptDesign): boolean {
  try {
    localStorage.setItem(PREFIX + id, `${JSON.stringify(about)}\n${text}`);
    return true;
  } catch {
    return false;
  }
}

/** Undoes `removeKept`. If a tab still had the design open and has stored it again, that stays. False as for `keepDesign`. */
export const bringBack = (removed: KeptDesign): boolean =>
  keptDesign(removed.id) !== null || keepDesign(removed);

/** To be called after a design was stored for the first time. Neither that one goes, nor what any tab works on. */
export async function removeOldest(newest: string): Promise<void> {
  const inUse = await claimedDesigns();
  const others = keptDesigns().filter(({ id }) => id !== newest);
  for (const { id } of others.slice(MAX_KEPT - 1)) if (!inUse.has(id)) removeKept(id);
}

export function removeKept(id: string): void {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    // Then there is nothing to remove either.
  }
}

/** null for what isn't a design or can't be read. */
function read(key: string): KeptDesign | null {
  if (!key.startsWith(PREFIX)) return null;
  const [about = '', ...text] = (localStorage.getItem(key) ?? '').split('\n');
  const { name, changedAt, isSaved, template } = asRecord(about);
  if (typeof name !== 'string' || typeof changedAt !== 'number') return null;
  return {
    id: key.slice(PREFIX.length),
    name,
    changedAt,
    isSaved: isSaved === true,
    template: typeof template === 'string' ? template : null,
    text: text.join('\n'),
  };
}

function asRecord(json: string): Readonly<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === 'object' && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
}
