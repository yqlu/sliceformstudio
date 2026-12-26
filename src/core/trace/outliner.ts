import { defined } from '../brand.ts';
import { signedArea } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, dot, scale } from '../geometry/vector.ts';
import { BORDER, SAME } from '../tolerances.ts';
import {
  type Area,
  areaOf,
  type Box,
  boxAround,
  cleaned,
  crossesItself,
  halfPlane,
  overlap,
  touch,
  without,
} from './areas.ts';
import { bendsBetween, bendsInFull, closedUp } from './bends.ts';
import { subtract as cutOut, goneRound, intersect, type Polyline, type Region, widen } from './clipper.ts';
import { bluntEdge, outlinesOf, type Place, type Side, type StripPieces } from './gaps.ts';
import { isUnder, LAYER, type Layer, layersOf } from './layers.ts';
import type { StripOutline } from './strip.ts';
import { type Edge, inwards, type Mark } from './wavefront.ts';

type At = Point<'group'>;

/** A place on the border of what a side has covered, and which of its edges that belongs to. */
interface Step {
  readonly mark: Mark;
  readonly first: number;
  readonly last: number;
}

/** Where the border of a side ends beside a place. */
interface Corner {
  readonly at: At;
  /** Half the width of the strip there. */
  readonly width: number;
  /** Between there and the place, in the direction of the side. */
  readonly edges: readonly Edge[];
}

/** Sides of a strip that follow each other and have one outline. */
interface Run {
  readonly strip: number;
  readonly plane: object;
  readonly sides: readonly Side[];
  readonly layerOf: (side: Side) => Layer;
  readonly lowest: Layer;
  readonly highest: Layer;
}

/** The outline of a run, before anything is cut out of it that only lies on it. */
interface Drawn {
  readonly outline: StripOutline;
  readonly box: Box;
}

/** The positions in two lists, one from its end and one from its start, up to which both are the same. */
interface Shared {
  readonly before: number;
  readonly after: number;
}

/**
 * Draws strips for one width.
 *
 * In a gap, each side of a strip has covered what it got to first. Everywhere else, a strip has its full width. Over a crossing,
 * the border of the strip on top runs straight from its corner before it to the one behind it.
 */
export class Outliner {
  /** For each strip. */
  readonly #runs: readonly (readonly Run[])[];
  readonly #all: readonly Run[];
  readonly #endsOnTop: readonly Run[];
  readonly #width: number;
  readonly #drawn = new Map<Run, Drawn>();
  readonly #steps = new Map<Side, readonly Step[]>();
  readonly #corners = new Map<Side, Shared>();
  readonly #borders = new Map<Side, readonly At[]>();
  readonly #covers = new Map<Place, Region>();
  readonly #thirds = new Map<Side, Region>();
  readonly #areas = new Map<Side, Area>();

  constructor({ sides }: StripPieces, halfWidth: number) {
    this.#runs = sides.map(runsOf);
    this.#all = this.#runs.flat();
    this.#endsOnTop = this.#all.filter(({ highest }) => highest === LAYER.endOver);
    this.#width = halfWidth;
  }

  outline(strip: number): StripOutline {
    return defined(this.#runs[strip], 'strip').flatMap((run) => {
      const above = this.#above(run);
      const { outline } = this.#draw(run);
      return above.length > 0 ? without(outline, above) : outline;
    });
  }

  #draw(run: Run): Drawn {
    const known = this.#drawn.get(run);
    if (known) return known;
    const outline = this.#piece(run.sides);
    const drawn = { outline, box: boxAround(outline.flat()) };
    this.#drawn.set(run, drawn);
    return drawn;
  }

  /** What lies on a run and isn't drawn later anyway. */
  #above(run: Run): Region {
    const own = this.#draw(run);
    const region: Polyline[] = [];
    const add = (other: Run, least: 0 | 1) => {
      if (other.highest - run.lowest < least || other.plane !== run.plane) return;
      if (touch(own.box, this.#draw(other).box)) region.push(...this.#partsAbove(run, other, least));
    };
    for (const other of run.lowest === LAYER.endUnder ? this.#all : this.#endsOnTop) {
      if (other.strip === run.strip) break;
      add(other, 1);
    }
    // All of a strip is drawn at once.
    let isLater = false;
    for (const other of defined(this.#runs[run.strip], 'strip')) {
      if (other === run) isLater = true;
      else add(other, isLater ? 0 : 1);
    }
    return region;
  }

  /** What of another run is at least so many layers higher than the part of this one that it lies on. */
  #partsAbove(run: Run, other: Run, least: 0 | 1): Region {
    const pairs = layersIn(run).flatMap((own) =>
      layersIn(other).flatMap((theirs) => (theirs - own >= least ? [{ own, theirs }] : [])),
    );
    return pairs.flatMap(({ own, theirs }) => {
      const parts = [
        ...(run.lowest < run.highest ? [this.#inLayer(run, own)] : []),
        ...(other.lowest < other.highest ? [this.#inLayer(other, theirs)] : []),
      ];
      return parts.reduce((region, part) => intersect(region, part), this.#draw(other).outline);
    });
  }

  /** Where the sides of a run are that lie in one layer. */
  #inLayer({ sides, layerOf }: Run, layer: Layer): Region {
    const own = sides.filter((side) => layerOf(side) === layer);
    return own.flatMap((side) => this.#around([side], [side.twin], () => false));
  }

  /** Sides that follow each other, without the strips that go over them. */
  #piece(sides: readonly Side[]): StripOutline {
    const back = sides.map(({ twin }) => twin).reverse();
    const outline = this.#around(sides, back, (side) => this.#endsAtBorder(side));
    const all = [...sides, ...back];
    const open = [...sides, defined(back.at(-1), 'side')].filter(
      (side) => isUnder(side) && !this.#endsAtBorder(side),
    );
    const own = new Set(all.map(({ gap }) => gap));
    const cut = [
      ...open.flatMap(({ to }) =>
        all.includes(crossingAt(to).over) ? this.#slitsAt(to) : this.#coverAt(to),
      ),
      // An end in full width can reach across the strip on top. What is there belongs to the next piece.
      ...open.flatMap(({ onward }) =>
        [onward?.gap, onward?.twin.gap].flatMap((gap) => (gap && !own.has(gap) ? outlinesOf(gap) : [])),
      ),
      ...all.flatMap((side) => (isInOnePiece(side) ? this.#inTheWay(side) : [])),
    ];
    return cut.length > 0 ? without(outline, cut) : outline;
  }

  /** `endsAtBorder` tells where to leave out what is under another strip. */
  #around(
    sides: readonly Side[],
    back: readonly Side[],
    endsAtBorder: (side: Side) => boolean,
  ): StripOutline {
    const last = defined(sides.at(-1), 'side');
    // A loop that is on top all the way has an outline on each side.
    const isLoop = last.onward === sides[0] && isInOnePiece(last);
    // The other way round, so that an outline is positive and a hole in it negative.
    const rings = isLoop ? [sides, back] : [[...sides, ...back]];
    const outline = cleaned(rings.map((ring) => this.#walk(ring, endsAtBorder).toReversed()));
    if (isLoop) return outline;
    // Where the strips over both of its ends take the same place, an outline goes round it the wrong way.
    if (outline.some(crossesItself)) return cleaned(goneRound(outline));
    return outline.filter((polygon) => signedArea(polygon) > 0);
  }

  /** Along sides, each of which leads to the next one. */
  #walk(ring: readonly Side[], endsAtBorder: (side: Side) => boolean): readonly At[] {
    // In the open, sides that follow each other have one border.
    const isOneBorder = (one: Side | undefined, next: Side) =>
      one !== undefined && !one.gap && !next.gap && one.onward === next;
    const first = ring.findIndex((side, i) => !isOneBorder(ring.at(i - 1), side));
    if (first < 0) return bendsInFull(closedUp(edgesOf(ring)), this.#width);
    const parts: Side[][] = [];
    for (const side of [...ring.slice(first), ...ring.slice(0, first)]) {
      if (isOneBorder(parts.at(-1)?.at(-1), side)) parts.at(-1)?.push(side);
      else parts.push([side]);
    }
    return parts.flatMap((sides, i) => {
      const [start, end] = [defined(sides[0], 'side'), defined(sides.at(-1), 'side')];
      const [before, next] = [parts.at(i - 1)?.at(-1), parts[(i + 1) % parts.length]?.[0]];
      const [turnsBefore, turnsBehind] = [before === start.twin, next === end.twin];
      const isCutOff = turnsBehind && endsAtBorder(end);
      const seen = start.gap
        ? this.#inGap(start, turnsBefore && !endsAtBorder(start.twin), turnsBehind && !isCutOff)
        : [...this.#inTheOpen(sides), ...(turnsBehind ? [end.to.at] : [])];
      if (isCutOff) return [...seen, ...this.#over(end.twin.before).toReversed()];
      return turnsBehind ? seen : [...seen, ...this.#over(end)];
    });
  }

  /** What a side has covered. It ends at the corners, or else at the places where the side does. */
  #inGap(side: Side, isWholeBefore: boolean, isWholeBehind: boolean): readonly At[] {
    const steps = this.#stepsOf(side);
    const start = isWholeBefore ? 0 : this.#cornerAfter(side.before).after;
    const end = isWholeBehind ? steps.length - 1 : this.#cornerAfter(side).before;
    return steps.slice(start, end + 1).map(({ mark }) => mark);
  }

  /** In full width, from beside one place to beside another one. */
  #inTheOpen(sides: readonly Side[]): readonly At[] {
    const [first, last] = [defined(sides[0], 'side'), defined(sides.at(-1), 'side')];
    return [this.#startOf(first).at, ...bendsInFull(edgesOf(sides), this.#width), this.#endOf(last).at];
  }

  /**
   * Whether a strip that goes under another one ends right at its border: they have the same corners in the gaps on both sides.
   * If not, what is on top is cut out of the strip.
   */
  #endsAtBorder({ to, gap, twin, after }: Side): boolean {
    const isBetweenGaps = gap !== null && twin.gap !== null && twin.before.onward === after;
    return to.crossing !== null && isBetweenGaps && this.#inTheWay(twin.before).length === 0;
  }

  /** The corners before a place on the border of a strip that goes on there, between the end of a side and the start of the next. */
  #over(side: Side): readonly At[] {
    const known = this.#borders.get(side);
    if (known) return known;
    const next = defined(side.onward, 'side behind the crossing');
    // In a gap, strips meet, unless one is on top.
    const isMeeting = side.gap !== null && next.gap !== null && (side.after === next || !side.to.crossing);
    const [from, to] = [this.#endOf(side), this.#startOf(next)];
    const between = bluntEdge(defined(from.edges.at(-1), 'edge'), defined(to.edges[0], 'edge'));
    const widthAt = (bend: number, at: At): number => {
      if (bend < from.edges.length) return from.width;
      if (bend > from.edges.length + between.length) return to.width;
      // Right at the crossing.
      const [near, far] = [distance(at, from.at), distance(at, to.at)];
      return from.width + (to.width - from.width) * (near + far > 0 ? near / (near + far) : 0.5);
    };
    const edges = [...from.edges, ...between, ...to.edges];
    // In the open, the border has already come along the first of these edges, or goes on along the last one.
    const [start, end] = [side.gap && from.at, next.gap && to.at];
    const border = isMeeting ? [] : bendsBetween(start, edges, end, widthAt);
    this.#borders.set(side, border);
    return border;
  }

  /** The strip on top at a crossing, up to the next place on both sides. If the same two cross there, only up to halfway. */
  #coverAt(place: Place): Region {
    const { at } = place;
    const { over, under } = crossingAt(place);
    const known = this.#covers.get(place);
    if (known) return known;
    const sides = [over, over.onward ?? []].flat();
    const cut = [
      ...[over.from, over.onward?.to].flatMap((next) =>
        next && next !== place && isBetween(next, over.strip, under.strip) ? [halfPlane(at, next.at)] : [],
      ),
      ...this.#inTheWay(over),
      ...(over.onward ? this.#inTheWay(over.onward.twin) : []),
    ];
    const all = this.#around(sides, sides.map(({ twin }) => twin).reverse(), () => false);
    const cover = cut.length > 0 ? cutOut(all, cut) : all;
    this.#covers.set(place, cover);
    return cover;
  }

  /** What a third strip has covered in a gap where a strip on its way over a crossing would lead across it. */
  #inTheWay(side: Side): Region {
    const { crossing, at } = side.to;
    const { onward, gap } = side;
    if (!onward || !crossing || !(gap || onward.gap)) return [];
    const known = this.#thirds.get(side);
    if (known) return known;
    const corners = [
      ...(gap ? [this.#endOf(side).at] : []),
      ...(onward.gap ? [this.#startOf(onward).at] : []),
    ];
    const reach = areaOf([...this.#borderOver(side), at]);
    const covered = [...new Set([gap, onward.gap])]
      .flatMap((one) => one?.rings.flat() ?? [])
      .filter(({ strip }) => strip !== crossing.over.strip && strip !== crossing.under.strip)
      .map((other) => this.#coveredBy(other))
      .filter((area) => overlap(reach, area, corners))
      .map(({ outline }) => outline);
    const thirds = covered.length > 0 ? intersect([reach.outline], covered) : [];
    this.#thirds.set(side, thirds);
    return thirds;
  }

  /** What a side has covered in its gap. */
  #coveredBy(side: Side): Area {
    const known = this.#areas.get(side);
    if (known) return known;
    const middle = side.edges.slice(1).map(({ from }) => from);
    const area = areaOf([...this.#stepsOf(side).map(({ mark }) => mark), ...middle.reverse()]);
    this.#areas.set(side, area);
    return area;
  }

  /** The border of a strip as far as it is on the other one at the end of a side. */
  #borderOver(side: Side): Polyline {
    const { over, under } = crossingAt(side.to);
    const next = defined(side.onward, 'side behind the crossing');
    const [a, b] = [over, under].map(({ edges }) => defined(edges.at(-1), 'edge').along) as [At, At];
    const far = (this.#width * (1 + Math.abs(dot(a, b)))) / Math.abs(cross(a, b));
    // In the open, that can begin before the crossing and end behind it.
    const inTheOpen = (at: At, edge: Edge | undefined, by: number): readonly At[] => {
      const { along, from, to } = defined(edge, 'edge');
      return [add(at, scale(along, Math.sign(by) * Math.min(Math.abs(by), distance(from, to))))];
    };
    const [from, to] = [this.#endOf(side).at, this.#startOf(next).at];
    return [
      ...(side.gap ? [] : inTheOpen(from, side.edges.at(-1), -far)),
      ...[from, ...this.#over(side), to],
      ...(next.gap ? [] : inTheOpen(to, next.edges[0], far)),
    ];
  }

  /**
   * A piece can go round and pass over its own end. All of it has one outline, so what is on top there shows only if the outline
   * follows its borders.
   */
  #slitsAt(place: Place): Region {
    const { over } = crossingAt(place);
    const sides = [over, over.onward?.twin ?? []].flat().filter(({ onward }) => onward);
    return sides.flatMap((side) => widen([this.#borderOver(side)], SAME.place));
  }

  /** From one end of a side in a gap to the other, with the way to each corner. */
  #stepsOf(side: Side): readonly Step[] {
    const known = this.#steps.get(side);
    if (known) return known;
    const { wavefront } = defined(side.gap, 'gap');
    let steps: readonly Step[] = [];
    side.edges.forEach((edge, i) => {
      const own = wavefront.pathOf(edge, this.#width).map((mark) => ({ mark, first: i, last: i }));
      if (i === 0) {
        steps = own;
        return;
      }
      const { before, after } = sharedBy(steps, own);
      const [a, b] = [defined(steps[before], 'step'), defined(own[after], 'step')];
      steps = [...steps.slice(0, before), { ...a, last: b.last }, ...own.slice(after + 1)];
    });
    this.#steps.set(side, steps);
    return steps;
  }

  /** Where the border of a side begins. In the open, that is right beside its first place. */
  #startOf(side: Side): Corner {
    const first = defined(side.edges[0], 'edge');
    if (!side.gap) return { at: this.#beside(side.from.at, first), width: this.#width, edges: [first] };
    const { mark, first: to } = defined(this.#stepsOf(side)[this.#cornerAfter(side.before).after], 'corner');
    return { at: mark, width: mark.width, edges: side.edges.slice(0, to + 1) };
  }

  #endOf(side: Side): Corner {
    const last = defined(side.edges.at(-1), 'edge');
    if (!side.gap) return { at: this.#beside(side.to.at, last), width: this.#width, edges: [last] };
    const { mark, last: from } = defined(this.#stepsOf(side)[this.#cornerAfter(side).before], 'corner');
    return { at: mark, width: mark.width, edges: side.edges.slice(from) };
  }

  /** In full width. */
  #beside(place: At, edge: Edge): At {
    return add(place, scale(inwards(edge), this.#width));
  }

  /** Where a side and the one after it in a gap part. Without a strip on top of another one, that is where they meet. */
  #cornerAfter(side: Side): Shared {
    const known = this.#corners.get(side);
    if (known) return known;
    const steps = this.#stepsOf(side);
    const shared = side.to.crossing
      ? sharedBy(steps, this.#stepsOf(side.after))
      : { before: steps.length - 1, after: 0 };
    this.#corners.set(side, shared);
    return shared;
  }
}

const crossingAt = ({ crossing }: Place) => defined(crossing, 'crossing');

const layersIn = ({ sides, layerOf }: Run): readonly Layer[] => [...new Set(sides.map(layerOf))];

function runsOf(sides: readonly Side[]): readonly Run[] {
  const runs: Side[][] = [];
  sides.forEach((side, i) => {
    const before = sides[i - 1];
    if (before?.onward === side && isInOnePiece(before)) runs.at(-1)?.push(side);
    else runs.push([side]);
  });
  // The first piece of a closed strip can begin at its end.
  const last = runs.at(-1)?.at(-1);
  if (runs.length > 1 && last && last.onward === sides[0] && isInOnePiece(last)) {
    runs[0] = [...(runs.pop() ?? []), ...(runs[0] ?? [])];
  }
  const layers = layersOf(sides);
  const layerOf = (side: Side) => defined(layers.get(side), 'layer');
  return runs.map((run) => {
    const own = run.map(layerOf).sort((a, b) => a - b);
    const { strip, plane } = defined(run[0], 'side');
    return {
      ...{ strip, plane, sides: run },
      layerOf,
      lowest: defined(own[0], 'layer'),
      highest: defined(own.at(-1), 'layer'),
    };
  });
}

/** Whether a strip has the same outline on both sides of the place at the end of a side. A loose end can end on top of it. */
function isInOnePiece(side: Side): boolean {
  const { crossing } = side.to;
  if (!crossing || !isUnder(side)) return true;
  const { over } = crossing;
  return over.strip !== side.strip && (over.isLoose || over.onward?.isLoose !== false);
}

/**
 * The way that two parts of a border share, up to where it is the widest. Behind that it can lead into another part of the gap:
 * two strips that cross twice in a row share all of the way from one crossing to the other one.
 */
function sharedBy(one: readonly Step[], other: readonly Step[]): Shared {
  let [before, after] = [one.length - 1, 0];
  let widest = { before, after, width: one[before]?.mark.width ?? 0 };
  while (before > 0 && after < other.length - 1 && one[before - 1]?.mark === other[after + 1]?.mark) {
    before -= 1;
    after += 1;
    const width = one[before]?.mark.width ?? 0;
    if (width < widest.width - BORDER.width) break;
    if (width > widest.width + BORDER.width) widest = { before, after, width };
  }
  return widest;
}

const edgesOf = (sides: readonly Side[]): readonly Edge[] =>
  sides.flatMap(({ edges }, i) => {
    const next = sides[i + 1]?.edges[0];
    return next ? [...edges, ...bluntEdge(defined(edges.at(-1), 'edge'), next)] : edges;
  });

/** Whether two strips cross at a place. */
const isBetween = ({ crossing }: Place, one: number, other: number): boolean =>
  (crossing?.over.strip === one && crossing.under.strip === other) ||
  (crossing?.over.strip === other && crossing.under.strip === one);
