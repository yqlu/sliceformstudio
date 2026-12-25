// Copies of designs in the storage of this browser. Nothing in it ever leaves the browser. What is stored:
//
//   key    sliceform-studio/design/<id>
//   value  one line of JSON about the design, then the text of a .slfm file

const PREFIX = 'sliceform-studio/design/';

/** Storage has room for 5 million characters, and one of the largest designs takes 100,000. */
const MAX_KEPT = 12;

export interface KeptDesign {
  readonly id: string;
  readonly name: string;
  /** In milliseconds, as from Date.now(). */
  readonly changedAt: number;
  /** Whether it was in this state when it was last saved as a file. */
  readonly isSaved: boolean;
  /** For openDesign. */
  readonly text: string;
}

/** Different from those of all other designs in this browser. */
export const newKeptId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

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

/** False if the browser has no room left or doesn't let this page store anything. */
export function keepDesign({ id, text, ...about }: KeptDesign): boolean {
  try {
    localStorage.setItem(PREFIX + id, `${JSON.stringify(about)}\n${text}`);
  } catch {
    return false;
  }
  for (const old of keptDesigns().slice(MAX_KEPT)) removeKept(old.id);
  return true;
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
  const { name, changedAt, isSaved } = asRecord(about);
  if (typeof name !== 'string' || typeof changedAt !== 'number') return null;
  return { id: key.slice(PREFIX.length), name, changedAt, isSaved: isSaved === true, text: text.join('\n') };
}

function asRecord(json: string): Readonly<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === 'object' && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
}
