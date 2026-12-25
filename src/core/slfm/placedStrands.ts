import { edgeIndex, type StrandIndex, strandIndex } from '../brand.ts';
import { shapeVertices } from '../model/shape.ts';
import type { StrandSpec } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { matchStrands } from '../pattern/strand.ts';
import type { Definition } from './definitions.ts';
import type { LegacyPlacement } from './schema.ts';
import { edgesExist, importStrands, isFullTile } from './strands.ts';

/** Only version 0.2 files store strands per placed tile. They matter when they differ from the definition's. */
export function importOwnStrands(
  placed: LegacyPlacement,
  { def, stored }: Definition,
): readonly StrandSpec[] | null | 'malformed' {
  if (!isFullTile(placed)) return null;
  if (!edgesExist(placed)) return 'malformed';
  if (placed.vertices.length !== shapeVertices(def.shape).length) return 'malformed';
  const own = importStrands(placed.patterns, def.shape);
  const same = own.length === stored.length && matchStrands(own, stored).every((match) => match !== null);
  const fromMotif = def.motif.kind !== 'none' && def.motif.kind !== 'infer';
  if (own.length === 0 || (same && fromMotif)) return null;
  const sides = placed.vertices.length;
  return placed.patterns.map((strand) => ({
    start: { edge: edgeIndex(strand.start.edge, sides), proportion: strand.start.proportion },
    end: { edge: edgeIndex(strand.end.edge, sides), proportion: strand.end.proportion },
    path: { kind: 'absolute', points: strand.internalVertices.map(([x, y]) => ({ x, y })) },
    ...(strand.customIndex === undefined ? {} : { template: strand.customIndex }),
  }));
}

/**
 * Tells how the strands of a placed tile are numbered now, because motifs list them in another order than files. Only
 * looks for them when it is asked, which few files need.
 */
export function newNumbers(
  placed: LegacyPlacement,
  { def, stored }: Definition,
  ownStrands: readonly StrandSpec[] | null,
): (old: number) => StrandIndex | null {
  if (ownStrands) return (old) => (old < ownStrands.length ? strandIndex(old) : null);
  let numbers: readonly (StrandIndex | null)[] | undefined;
  return (old) => {
    const before = () => (placed.patterns ? importStrands(placed.patterns, def.shape) : stored);
    numbers ??= matchStrands(before(), generateStrands(def));
    return numbers[old] ?? null;
  };
}
