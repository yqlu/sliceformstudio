import { z } from 'zod';
import { ok, type Result } from '../brand.ts';
import { exactIfPossible } from '../commands/exactGroups.ts';
import { distance } from '../geometry/vector.ts';
import { readAs } from '../json.ts';
import type { Design, Group, Join } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../model/designIndex.ts';
import { flatPieces } from '../model/flatPieces.ts';
import { MEANT_TO_TOUCH } from '../tolerances.ts';
import { join } from './schema.ts';

// Reads files of the beta that have their links in the groups. The version is the same, so only the fields tell. Everything
// that is written down like today goes through the schema of today, and this module looks at the rest.

const olderGroup = z.looseObject({
  /** Only measured groups have them. */
  planarJoins: z.unknown().optional(),
  nonPlanarJoins: z.array(join),
});
const olderFile = z.looseObject({ groups: z.array(olderGroup) });

/** Whether it is a file of that time, damaged or not. */
export const isOlderBeta = (json: unknown): boolean =>
  typeof json === 'object' && json !== null && !('links' in json) && 'crop' in json;

/** `check` reads JSON in the shape of today. */
export function readOlderBeta<E>(
  json: unknown,
  check: (json: unknown) => Result<Design, E>,
): Result<Design, E | { readonly kind: 'malformed'; readonly path: string }> {
  const older = readAs(olderFile, json);
  if (!older.ok) return older;
  const { groups } = older.value;
  const read = check({
    ...older.value,
    groups: groups.map(({ planarJoins, nonPlanarJoins: _, ...group }) => ({ ...group, joins: planarJoins })),
    links: groups.flatMap(({ nonPlanarJoins }) => nonPlanarJoins),
  });
  return read.ok ? ok(inFlatPieces(read.value)) : read;
}

/** Linking two groups made one of them. */
function inFlatPieces(design: Design): Design {
  const index = indexDesign(design);
  let made = 0;
  // All others are named by their place.
  const newId = () => `piece ${made++}`;
  // Of groups with rounded positions. In others, whatever was meant to touch does.
  const small = new Set(
    design.links.filter((link) => {
      const { group } = index.tile(link.a.tile);
      return group.kind === 'measured' && gapAt(index, link) < MEANT_TO_TOUCH;
    }),
  );
  const links = design.links.filter((link) => !small.has(link));
  const groups = design.groups.flatMap((group): readonly Group[] => {
    const own = index.links(group.id);
    const joins = [...index.joins(group.id), ...own.filter((link) => small.has(link))];
    const joined = group.kind === 'measured' ? { ...group, joins } : group;
    const pieces = flatPieces(
      joined,
      joins,
      own.filter((link) => !small.has(link)),
      newId,
    );
    return pieces.length === 1 ? pieces : pieces.map((piece) => exactIfPossible(piece, design.palette));
  });
  return { ...design, groups, links };
}

function gapAt(index: DesignIndex, { a, b }: Join): number {
  const [one, other] = [edgeInGroup(index, a), edgeInGroup(index, b)];
  return Math.max(distance(one[0], other[1]), distance(one[1], other[0]));
}
