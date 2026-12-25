import { sortedBy } from '../../core/geometry/numeric.ts';

/**
 * Always in the same order, while the one in the design changes with what lies on top. Ids are made one after the other, see
 * `newId`.
 */
export const byAge = <T>(items: readonly T[], idOf: (item: T) => string): readonly T[] =>
  sortedBy(items, (item) => Number.parseInt(idOf(item), 36));
