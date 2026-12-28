import { defined, type GroupId, type HexColor } from '../../core/brand.ts';
import { isFilled } from '../../core/geometry/polygon.ts';
import { distanceToSegment } from '../../core/geometry/segment.ts';
import { type Affine, apply, invert, type Point } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import { outlinePieces, piecesOf, type StripPieces } from '../../core/trace/outline.ts';
import { recolorStrips, type StripRef } from '../../core/trace/recolor.ts';
import type { Strip, StripOutline, TracedGroup } from '../../core/trace/strip.ts';
import { traceDesign } from '../../core/trace/traceDesign.ts';
import { type Box, boxAround } from '../drawing/box.ts';
import { polygonPath } from '../drawing/paths.ts';
import { byAge } from '../store/byAge.ts';

/** Names a strip for as long as the tiles stay as they are. */
export type StripKey = string;
export const stripKey = ({ group, strip }: StripRef): StripKey => `${group}/${strip}`;

export interface ShownStrip {
  readonly key: StripKey;
  readonly ref: StripRef;
  /** From 1, over all groups, so that no two have the same. */
  readonly number: number;
  readonly strip: Strip;
  /** null if it isn't painted. */
  readonly color: HexColor | null;
  /** Only worked out when someone asks for it, and then for all strips. */
  readonly drawn: DrawnStrip;
}

interface DrawnStrip {
  readonly outline: StripOutline;
  /** The same as an SVG path. */
  readonly path: string;
  readonly box: Box | null;
}

/** All strips of one color, in the order in which they are cut. */
export interface ColorOfStrips {
  /** null for those that aren't painted. */
  readonly color: HexColor | null;
  readonly strips: readonly ShownStrip[];
}

/** A group with everything that is linked to it. Its strips are drawn together, also where they lead from group to group. */
export interface ShownSurface {
  /** The first group. All places are in its coordinates. */
  readonly group: GroupId;
  readonly toCanvas: Affine<'group', 'canvas'>;
  readonly strips: readonly ShownStrip[];
  /** Where two strips are on the same level. */
  readonly conflicts: readonly Point<'group'>[];
}

/** Everything that strip view shows of a design. */
export interface StripView {
  readonly design: Design;
  readonly traced: readonly TracedGroup[];
  /** In paint order: the last one is on top. */
  readonly surfaces: readonly ShownSurface[];
  /** Those of all surfaces, in the same order. */
  readonly strips: readonly ShownStrip[];
  /** In the order in which they were first used. The last one is for strips that aren't painted, also if there are none. */
  readonly colors: readonly ColorOfStrips[];
  /** Around everything on the canvas. null if there are no strips. Needs the outlines, too. */
  readonly box: Box | null;
  /** Something is wrong with the app, so they can't be worked out. Then there are none. */
  readonly hasFailed: boolean;
}

/** Makes something again only if one of the things that it depends on is another one than the last time. */
function remembered<T>(): (dependsOn: readonly unknown[], make: () => T) => T {
  let last: { readonly dependsOn: readonly unknown[]; readonly made: T } | null = null;
  return (dependsOn, make) => {
    if (!last?.dependsOn.every((part, i) => part === dependsOn[i])) last = { dependsOn, made: make() };
    return last.made;
  };
}

/** null if that isn't possible. The column, the canvas and the dialogs all ask for strips while they are drawn. */
function attempt<T>(make: () => T): T | null {
  try {
    return make();
  } catch (error) {
    console.error(error);
    return null;
  }
}

const traced = remembered<readonly TracedGroup[] | null>();
const pieces = remembered<readonly StripPieces[] | null>();
const drawn = remembered<readonly (readonly DrawnStrip[])[] | null>();
const shown = remembered<StripView>();
const failed = remembered<StripView>();

/**
 * With 1,160 tiles, tracing, finding the pieces and outlining them take about 50 ms each. Painting needs none of that, and a
 * new width only the last. Never throws, because a mistake in tracing would take the whole editor down.
 */
export function stripViewOf(design: Design): StripView {
  return drawingOf(design) ? stripsOf(design) : failed([design], () => withoutStrips(design));
}

/** The same without outlines, for whoever doesn't draw them flat. They are there as soon as someone asks for them. */
export function stripsOf(design: Design): StripView {
  const { palette, groups, links, colors, settings } = design;
  const trace = traced([palette, groups, links, settings.extension], () =>
    attempt(() => traceDesign(design)),
  );
  return shown(
    [trace, palette, groups, links, colors, settings],
    () => (trace && attempt(() => assemble(design, trace))) ?? withoutStrips(design),
  );
}

function tracedPieces(design: Design): readonly StripPieces[] | null {
  const { traced: trace } = stripsOf(design);
  return pieces([trace], () => attempt(() => trace.map((group) => piecesOf(design, group))));
}

/** null if it isn't possible. */
function drawingOf(design: Design): readonly (readonly DrawnStrip[])[] | null {
  const { settings } = design;
  const inPieces = tracedPieces(design);
  return drawn(
    [inPieces, settings.thickness],
    () => inPieces && attempt(() => inPieces.map((group) => outlinePieces(group, settings).map(drawnStrip))),
  );
}

/** What `stripViewOf` needs, in parts that are short enough to be done while nobody waits. */
export const drawingAhead = (design: Design): readonly (() => void)[] => [
  () => tracedPieces(design),
  () => drawingOf(design),
];

const withoutStrips = (design: Design): StripView => ({
  design,
  traced: [],
  surfaces: [],
  strips: [],
  colors: [{ color: null, strips: [] }],
  box: null,
  hasFailed: true,
});

const drawnStrip = (outline: StripOutline): DrawnStrip => ({
  outline,
  path: outline.map(polygonPath).join(''),
  box: boxAround(outline.flat()),
});

function assemble(design: Design, trace: readonly TracedGroup[]): StripView {
  const colored = recolorStrips(design.colors, trace);
  const colorOf = new Map(
    colored.flatMap(({ color, strips }) => strips.map((ref) => [stripKey(ref), color.color])),
  );
  const firstNumbers = numbersFrom(trace);
  const places = placesOf(design);
  // Kept here as well. While the width changes, the views before and after it are both in use, and only the last drawing is remembered.
  let own: ReturnType<typeof drawingOf> = null;
  const drawing = () => {
    own ??= drawingOf(design);
    return own;
  };
  const surfaces = trace.map(
    ({ group, strips, conflicts }, g): ShownSurface => ({
      group,
      toCanvas: defined(places.get(group), 'place'),
      conflicts,
      strips: strips.map((strip, s): ShownStrip => {
        const ref = { group, strip: strip.index };
        const key = stripKey(ref);
        const number = defined(firstNumbers.get(group), 'number') + s;
        const color = colorOf.get(key) ?? null;
        return lazily({ key, ref, number, strip, color }, 'drawn', () =>
          defined(drawing()?.[g]?.[s], 'drawing'),
        );
      }),
    }),
  );
  const strips = surfaces.flatMap((surface) => surface.strips);
  const byKey = new Map(strips.map((strip) => [strip.key, strip]));
  const colors = [
    ...colored.map(({ color, strips: refs }) => ({
      color: color.color,
      strips: refs.map((ref) => defined(byKey.get(stripKey(ref)), 'strip')),
    })),
    { color: null, strips: strips.filter(({ color }) => color === null) },
  ];
  const view = { design, traced: trace, surfaces, strips, colors, hasFailed: false };
  return lazily(view, 'box', () =>
    boxAround(
      surfaces.flatMap(({ toCanvas, strips: own }) =>
        own.flatMap(({ drawn }) => drawn.outline.flat().map((corner) => apply(toCanvas, corner))),
      ),
    ),
  );
}

/**
 * Adds something that is only worked out when someone asks for it, and then once. Whoever lists all properties doesn't see it:
 * React does that with everything it draws while the app is developed, and that would be asking.
 */
function lazily<T extends object, K extends string, V>(
  object: T,
  name: K,
  make: () => V,
): T & Readonly<Record<K, V>> {
  let made: { readonly value: V } | null = null;
  const get = () => {
    made ??= { value: make() };
    return made.value;
  };
  return Object.defineProperty(object, name, { get }) as T & Readonly<Record<K, V>>;
}

/** By age: which group lies on top changes with every press on its tiles, and numbers shouldn't. */
function numbersFrom(trace: readonly TracedGroup[]): ReadonlyMap<GroupId, number> {
  let next = 1;
  return new Map(
    byAge(trace, ({ group }) => group).map(({ group, strips }) => {
      const first = next;
      next += strips.length;
      return [group, first];
    }),
  );
}

const placesOf = ({ groups }: Design): ReadonlyMap<GroupId, Affine<'group', 'canvas'>> =>
  new Map(groups.map(({ id, toCanvas }) => [id, toCanvas]));

/** The strip on top at a place, or else the nearest one within reach. `reach` is in px on the canvas. */
export function stripAt({ surfaces }: StripView, at: Point<'canvas'>, reach: number): ShownStrip | null {
  const near = surfaces.flatMap(({ toCanvas, strips }) => {
    const place = apply(invert(toCanvas), at);
    return strips.filter(({ drawn }) => isNear(drawn.box, place, reach)).map((strip) => ({ strip, place }));
  });
  const under = near.findLast(({ strip, place }) => isFilled(strip.drawn.outline, place));
  if (under) return under.strip;
  let [nearest, toNearest]: [ShownStrip | null, number] = [null, reach];
  for (const { strip, place } of near) {
    const far = distanceTo(strip.drawn.outline, place);
    if (far < toNearest) [nearest, toNearest] = [strip, far];
  }
  return nearest;
}

const isNear = (box: Box | null, { x, y }: Point<'group'>, reach: number): boolean =>
  box !== null &&
  x > box.left - reach &&
  x < box.right + reach &&
  y > box.top - reach &&
  y < box.bottom + reach;

const distanceTo = (outline: StripOutline, at: Point<'group'>): number =>
  Math.min(
    ...outline.flatMap((polygon) =>
      polygon.map((corner, i) =>
        distanceToSegment(at, [corner, defined(polygon[(i + 1) % polygon.length], 'corner')]),
      ),
    ),
  );
