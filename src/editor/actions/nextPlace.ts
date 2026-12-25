export type Step = 1 | -1;

/** Of the next one in a circle, or of the first one if none of them is the current one. */
export function nextPlace<T>(list: readonly T[], isCurrent: (item: T) => boolean, step: Step): number {
  const at = list.findIndex(isCurrent);
  return at < 0 ? 0 : (at + step + list.length) % list.length;
}
