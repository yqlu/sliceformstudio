/** What this tab has claimed, and how to give it up. */
const claimed = new Map<string, () => void>();

/** Whether this tab is now the only one that writes a stored design, or another one is. Not every browser can tell. */
type Claim = 'mine' | 'taken' | 'unknown';

/** ms. A tab that was just closed or reloaded can hold on to its claim for a moment. */
const PATIENCE = 500;

/** Lasts until this tab releases it or is closed. */
export function claim(id: string): Promise<Claim> {
  if (claimed.has(id)) return Promise.resolve('mine');
  // Browsers only have locks on pages with https.
  if (!('locks' in navigator)) return Promise.resolve('unknown');
  return new Promise((resolve) => {
    navigator.locks
      .request(`sliceform-studio/design/${id}`, { signal: AbortSignal.timeout(PATIENCE) }, () => {
        resolve('mine');
        // The lock lasts as long as this promise.
        return new Promise<void>((release) => claimed.set(id, release));
      })
      .catch(() => resolve('taken'));
  });
}

export function releaseAllBut(id: string | null): void {
  for (const [other, release] of claimed) {
    if (other === id) continue;
    release();
    claimed.delete(other);
  }
}
