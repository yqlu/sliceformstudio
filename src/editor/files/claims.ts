/** Of the locks, which every tab of this browser can see. */
const PREFIX = 'sliceform-studio/design/';

/** Whether this tab is now the only one that writes a stored design, or another one is. Not every browser can tell. */
type Claim = 'mine' | 'taken' | 'unknown';

interface Request {
  readonly claim: Promise<Claim>;
  /** Also works while the browser hasn't answered yet. */
  readonly giveUp: () => void;
}

/** What this tab has claimed or is asking for. */
const requests = new Map<string, Request>();

/** ms. A tab that was just closed or reloaded can hold on to its claims for a moment. */
const PATIENCE = 500;

/** Both the claim and the answer last until `claimOnly` is called for something else, or until this tab is closed. */
export function claim(id: string): Promise<Claim> {
  const request = requests.get(id) ?? ask(id);
  requests.set(id, request);
  return request.claim;
}

function ask(id: string): Request {
  // Browsers only have locks on pages with https.
  if (!('locks' in navigator)) return { claim: Promise.resolve('unknown'), giveUp: () => {} };
  let giveUp = () => {};
  const isGivenUp = new Promise<void>((resolve) => {
    giveUp = resolve;
  });
  const claim = new Promise<Claim>((resolve) => {
    navigator.locks
      .request(PREFIX + id, { signal: AbortSignal.timeout(PATIENCE) }, () => {
        resolve('mine');
        // The lock lasts as long as this promise.
        return isGivenUp;
      })
      .catch(() => resolve('taken'));
  });
  return { claim, giveUp };
}

/** Claims the design that is open now, if it is stored, and gives up all others. */
export function claimOnly(id: string | null): void {
  for (const [other, { giveUp }] of requests) {
    if (other === id) continue;
    giveUp();
    requests.delete(other);
  }
  if (id !== null) void claim(id);
}

/** What this and all other tabs work on, as far as the browser can tell. */
export async function claimedDesigns(): Promise<ReadonlySet<string>> {
  let elsewhere = await claimedElsewhere();
  if (elsewhere.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, PATIENCE));
    elsewhere = await claimedElsewhere();
  }
  return new Set([...requests.keys(), ...elsewhere]);
}

async function claimedElsewhere(): Promise<readonly string[]> {
  if (!('locks' in navigator)) return [];
  const { held = [] } = await navigator.locks.query().catch(() => ({ held: [] }));
  return held
    .flatMap(({ name }) => (name?.startsWith(PREFIX) ? name.slice(PREFIX.length) : []))
    .filter((id) => !requests.has(id));
}
