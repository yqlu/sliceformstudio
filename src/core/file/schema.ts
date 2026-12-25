import { z } from 'zod';
import {
  colorGroupId,
  degrees,
  edgeIndex,
  groupId,
  hexColor,
  radians,
  strandIndex,
  tileDefId,
  tileId,
} from '../brand.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { ringSize, rotationStep } from '../exact/ring.ts';
import { isRigid } from '../geometry/space.ts';
import type { Design } from '../model/design.ts';

// The Design type as a schema, for files. It only looks at each value by itself. Whether they fit together is up to
// validateDesign. Fields are saved in the order in which they are listed here.

/** Reports a value that has the right type but isn't possible. */
const impossible = (input: unknown, message: string, path: PropertyKey[] = []) =>
  ({ code: 'custom', input, message, path }) as const;

/**
 * Damage can make a number so large that adding a pixel to it changes nothing. Looking for a free place on the canvas
 * would never end then.
 */
const number = z.number().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const place = z.int().min(0);
/** edgeIndex wraps around. With one side more than the number says, it never does, so a wrong number stays wrong. */
const edge = place.transform((index) => edgeIndex(index, index + 1));
const tile = z.string().transform(tileId);
const definition = z.string().transform(tileDefId);

const point = z.object({ x: number, y: number });
const affine = z.object({ a: number, b: number, c: number, d: number, e: number, f: number });
const placement = affine.refine(isRigid, 'Changes sizes');
const view = affine.refine(({ a, d }) => a > 0 && d > 0, 'Shows nothing');

const fraction = z.object({ num: z.int(), den: z.int() });
const length = z.object({
  integer: z.int(),
  cosines: z.array(z.object({ coeff: z.int(), angle: fraction })),
  denominator: z.int(),
});
/** Far more sides than any ring has directions for. It keeps a damaged number from filling the memory. */
const MAX_SIDES = 1000;
const shape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('regular'), sides: z.int().max(MAX_SIDES) }),
  z.object({ kind: z.literal('exact'), angles: z.array(fraction), lengths: z.array(length) }),
  z.object({ kind: z.literal('measured'), vertices: z.array(point).min(3) }),
]);

const symmetry = z.enum(['mirrorExtend', 'mirrorTruncate', 'none']);
const template = z.object({
  edges: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('every'), interval: number, start: number, span: number }),
    z.object({
      kind: z.literal('manual'),
      pairs: z.array(z.object({ start: edge, end: edge, flipped: z.boolean() })),
    }),
  ]),
  startOffset: number,
  endOffset: number,
  symmetry,
  controlPoints: z.array(point),
});
const angle = number.transform(degrees);
const motif = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('star'), angle, depth: number }),
  z.object({ kind: z.literal('rosette'), angle, depth: number }),
  z.object({ kind: z.literal('extendedRosette'), angle, depth: number }),
  z.object({ kind: z.literal('hankin'), angle, offset: number }),
  z.object({ kind: z.literal('infer') }),
  z.object({ kind: z.literal('custom'), templates: z.array(template) }),
]);
const tileDef = z.object({
  id: definition,
  shape,
  motif,
  turn: number.transform(radians).exactOptional(),
});

const strandEnd = z.object({ edge, proportion: number });
const strand = z.object({
  start: strandEnd,
  end: strandEnd,
  path: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('edgeRelative'), points: z.array(point), symmetry }),
    z.object({ kind: z.literal('absolute'), points: z.array(point) }),
  ]),
  template: z.int().exactOptional(),
});
const placedTile = z.object({ id: tile, def: definition });
const ownStrands = z.array(strand).exactOptional();

const edgeRef = z.object({ tile, edge });
const join = z.object({ a: edgeRef, b: edgeRef });

const measuredGroup = z.object({
  kind: z.literal('measured'),
  id: z.string().transform(groupId),
  toCanvas: placement,
  tiles: z.array(placedTile.extend({ toGroup: placement, ownStrands })),
  planarJoins: z.array(join),
  nonPlanarJoins: z.array(join),
});

const exactGroup = z
  .object({
    kind: z.literal('exact'),
    id: z.string().transform(groupId),
    toCanvas: placement,
    ring: z.object({ order: z.int(), denominator: z.int() }),
    tiles: z.array(placedTile.extend({ rotation: z.int(), vertex0: z.array(z.int()), ownStrands })),
    nonPlanarJoins: z.array(join),
  })
  .transform(({ kind, id, toCanvas, ring, tiles, nonPlanarJoins }, { issues }) => {
    const size = ringSize(ring.order, ring.denominator);
    if (!size) {
      issues.push(impossible(ring, 'No such ring', ['ring']));
      return z.NEVER;
    }
    const placed = tiles.flatMap(({ id, def, rotation, vertex0, ...own }, i) => {
      const turn = rotationStep(rotation, size.order);
      if (turn !== rotation) issues.push(impossible(rotation, 'No such rotation', ['tiles', i, 'rotation']));
      if (ringOf(size.order).isVector(vertex0)) return [{ id, def, rotation: turn, vertex0, ...own }];
      issues.push(impossible(vertex0, 'Not a place in the ring', ['tiles', i, 'vertex0']));
      return [];
    });
    return { kind, id, toCanvas, ring: size, tiles: placed, nonPlanarJoins };
  });

const cropPoint = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vertex'), tile, vertex: place }),
  z.object({ kind: z.literal('edgeMidpoint'), edge: edgeRef }),
  z.object({ kind: z.literal('center'), tile }),
]);

const colorGroup = z.object({
  id: z.string().transform(colorGroupId),
  color: z.string().transform((text, { issues }) => {
    const color = hexColor(text);
    if (!color) issues.push(impossible(text, 'Not a color'));
    return color ?? z.NEVER;
  }),
  name: z.string(),
  strips: z.array(
    z.array(
      z.object({
        tile,
        strand: place.transform(strandIndex),
        part: z.tuple([number, number]).exactOptional(),
      }),
    ),
  ),
});

const settings = z.object({
  thickness: number,
  extension: number,
  outline: z.boolean(),
  stripHeight: number,
  widthFactor: number,
  interSpacing: number,
  printWidth: number,
  printHeight: number,
});

const design = z.object({
  palette: z.array(tileDef),
  groups: z.array(z.discriminatedUnion('kind', [measuredGroup, exactGroup])),
  crop: z.object({ enabled: z.boolean(), points: z.array(cropPoint) }),
  colors: z.array(colorGroup),
  settings,
  view,
});

/** Without `readonly`, and without the spaces of points, which only exist as types. */
type Plain<T> = T extends string | number | boolean
  ? T
  : T extends readonly [infer A, infer B]
    ? [Plain<A>, Plain<B>]
    : T extends readonly (infer E)[]
      ? Plain<E>[]
      : { -readonly [K in keyof T as K extends symbol ? never : K]: Plain<T[K]> };
/** Whether two types are the same, down to which fields are optional. */
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/** Doesn't compile unless the schema and the Design type have the same fields, with the same types. */
export const designSchema: Same<Plain<z.output<typeof design>>, Plain<Design>> extends true
  ? z.ZodType<Design>
  : never = design;
