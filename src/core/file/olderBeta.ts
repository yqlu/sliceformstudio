import { z } from 'zod';
import { assertNever, err, ok, type Result } from '../brand.ts';
import { exactIfPossible } from '../commands/exactGroups.ts';
import { cropGroups } from '../crop/cropGroups.ts';
import { apply, type Point } from '../geometry/space.ts';
import { distance, midpoint } from '../geometry/vector.ts';
import { readAs } from '../json.ts';
import type { Design, Group, Join } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../model/designIndex.ts';
import { flatPieces } from '../model/flatPieces.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { MEANT_TO_TOUCH } from '../tolerances.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { edge, join, tile } from './schema.ts';

// Reads files of the beta that have one crop for the whole canvas and links in the groups. Their version is the same as today,
// so only the fields tell. Everything that is written down like today goes through the schema of today, and this module looks at
// the rest.

const cropPoint = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vertex'), tile, vertex: z.int().min(0) }),
  z.object({ kind: z.literal('edgeMidpoint'), edge: z.object({ tile, edge }) }),
  z.object({ kind: z.literal('center'), tile }),
]);
type CropPoint = z.output<typeof cropPoint>;

const olderFile = z.looseObject({
  groups: z.array(
    z.looseObject({
      /** Only measured groups have them. */
      planarJoins: z.unknown().optional(),
      nonPlanarJoins: z.array(join),
    }),
  ),
  crop: z.object({ enabled: z.boolean(), points: z.array(cropPoint) }),
});

/** Whether it is a file of that time, damaged or not. */
export const isOlderBeta = (json: unknown): boolean =>
  typeof json === 'object' && json !== null && 'crop' in json && !('links' in json);

export function readOlderBeta(json: unknown): Result<Design, Flaw> {
  const older = readAs(olderFile, json);
  if (!older.ok) return older;
  const { crop, groups, ...others } = older.value;
  const read = checkedDesign({
    ...others,
    groups: groups.map(({ planarJoins, nonPlanarJoins: _, ...group }) => ({
      ...group,
      joins: planarJoins,
      crop: null,
    })),
    links: groups.flatMap(({ nonPlanarJoins }) => nonPlanarJoins),
  });
  if (!read.ok) return read;
  const index = indexDesign(read.value);
  const corners = crop.points.map((point) => placeOf(index, point));
  if (corners.includes(null)) {
    return err({ kind: 'inconsistent', problems: ['A crop point refers to something that is missing'] });
  }
  const cropped = cropGroups(
    read.value.groups,
    corners.filter((corner) => corner !== null),
    crop.enabled,
  );
  return ok(inFlatPieces({ ...read.value, groups: cropped }));
}

/** null if there is no such tile, or if it has no such corner or edge. */
function placeOf(index: DesignIndex, point: CropPoint): Point<'canvas'> | null {
  const id = point.kind === 'edgeMidpoint' ? point.edge.tile : point.tile;
  if (!index.hasTile(id)) return null;
  const placed = index.tile(id);
  const inTile = placeInTile(placed.def.shape, point);
  return inTile && apply(index.toCanvas(placed), inTile);
}

function placeInTile(shape: TileShape, point: CropPoint): Point<'tile'> | null {
  switch (point.kind) {
    case 'vertex':
      return shapeVertices(shape)[point.vertex] ?? null;
    case 'edgeMidpoint': {
      const line = shapeEdges(shape)[point.edge.edge];
      return line ? midpoint(line) : null;
    }
    case 'center':
      return { x: 0, y: 0 };
    default:
      return assertNever(point);
  }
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
