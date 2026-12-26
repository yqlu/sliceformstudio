import { z } from 'zod';
import { assertNever, err, ok, type Result, radians, type TileId, tileId } from '../brand.ts';
import { exactIfPossible } from '../commands/exactGroups.ts';
import { cropGroups } from '../crop/cropGroups.ts';
import { apply, type Point } from '../geometry/space.ts';
import { distance, midpoint } from '../geometry/vector.ts';
import { readAs } from '../json.ts';
import { changeStrips } from '../model/colors.ts';
import type { Design, Group, Join, PaintedStrand } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../model/designIndex.ts';
import { flatPieces } from '../model/flatPieces.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { placeStrands } from '../pattern/place.ts';
import { withStoredStrands } from '../pattern/storedStrands.ts';
import { matchStrands, type Strand } from '../pattern/strand.ts';
import { strandsIn } from '../pattern/strandsIn.ts';
import { MEANT_TO_TOUCH } from '../tolerances.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { BY_PLACE } from './ids.ts';
import { edge, join, number, point, symmetry, tile } from './schema.ts';

// Reads files of the beta that have one crop for the whole canvas, links in the groups, and strands for single tiles. Their
// version is the same as today, so only the fields tell. Everything that is written down like today goes through the schema of
// today, and this module looks at the rest.

const cropPoint = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vertex'), tile, vertex: z.int().min(0) }),
  z.object({ kind: z.literal('edgeMidpoint'), edge: z.object({ tile, edge }) }),
  z.object({ kind: z.literal('center'), tile }),
]);
type CropPoint = z.output<typeof cropPoint>;

const strandEnd = z.object({ edge, proportion: number, angle: number.transform(radians).exactOptional() });
const strand = z.object({
  start: strandEnd,
  end: strandEnd,
  path: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('edgeRelative'), points: z.array(point), symmetry }),
    z.object({ kind: z.literal('absolute'), points: z.array(point) }),
  ]),
  template: z.int().exactOptional(),
});

const olderFile = z.looseObject({
  groups: z.array(
    z.looseObject({
      tiles: z.array(z.looseObject({ ownStrands: z.array(strand).optional() })),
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
    groups: groups.map(({ planarJoins, nonPlanarJoins: _, tiles, ...group }) => ({
      ...group,
      tiles: tiles.map(({ ownStrands: _, ...placed }) => placed),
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
  const placed = groups.flatMap(({ tiles }, g) =>
    tiles.flatMap(({ ownStrands = [] }, t) =>
      ownStrands.length > 0 ? [[tileId(BY_PLACE.tile(g, t)), ownStrands] as const] : [],
    ),
  );
  const hasEdges = ([id, strands]: (typeof placed)[number]) => {
    const { length } = shapeEdges(index.tile(id).def.shape);
    return strands.every(({ start, end }) => start.edge < length && end.edge < length);
  };
  if (!placed.every(hasEdges)) {
    return err({ kind: 'inconsistent', problems: ['A strand of a tile refers to a missing edge'] });
  }
  const own = new Map(
    placed.map(([id, strands]) => [id, placeStrands(index.tile(id).def.shape, strands)] as const),
  );
  return ok(withoutOwnStrands(inFlatPieces({ ...read.value, groups: cropped }), own));
}

/** Paint names strands by their place in the list that the tile had. */
function withoutOwnStrands(design: Design, own: ReadonlyMap<TileId, readonly Strand[]>): Design {
  let made = 0;
  const { design: whole } = withStoredStrands(design, own, () => `own ${made++}`);
  const now = strandsIn(indexDesign(whole));
  const numbers = new Map(
    [...own].map(([id, strands]) => [id, matchStrands(strands, now.of(id).strands)] as const),
  );
  const renumbered = (painted: PaintedStrand): readonly PaintedStrand[] => {
    const known = numbers.get(painted.tile);
    if (!known) return [painted];
    const strand = known[painted.strand] ?? null;
    return strand === null ? [] : [{ ...painted, strand }];
  };
  return { ...whole, colors: changeStrips(whole.colors, (strip) => strip.flatMap(renumbered)) };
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
