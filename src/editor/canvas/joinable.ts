import { useSyncExternalStore } from 'react';
import { assertNever, type EdgeIndex, type TileDefId } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import { freeEdges, hasEdge, type PlacedEdge } from '../../core/commands/edges.ts';
import { joinProblem } from '../../core/commands/joinEdges.ts';
import { linkProblem } from '../../core/commands/linkEdges.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { distanceToSegment } from '../../core/geometry/segment.ts';
import { apply, invert, type Point } from '../../core/geometry/space.ts';
import { distance, midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef, Group } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, edgeKey } from '../../core/model/designIndex.ts';
import type { Switches } from '../store/editorState.ts';
import type { Selection } from '../store/mode.ts';
import type { Precision } from './precision.ts';

/** An edge on the canvas, or one on a card of the palette, which stands for a new copy. */
export type PickedEdge = EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex };

/** px on the screen. How near an edge a click has to be to join the edge that waits to it. */
export const CLICK_REACH: Readonly<Record<Precision, number>> = { fine: 14, coarse: 22 };
/**
 * The same for the pointer that lets go of an edge. In the legacy app it was 10 at 1:1 and less when zoomed out, so that it
 * was hard to hit in a large design.
 */
export const DROP_REACH: Readonly<Record<Precision, number>> = { fine: 18, coarse: 28 };

/** The edge that waits for the one to join it to. */
export function waitingEdge(selection: Selection): PickedEdge | null {
  switch (selection.kind) {
    case 'edge':
      return selection.edge;
    case 'paletteEdge':
      return selection;
    case 'none':
    case 'tileDef':
    case 'group':
    case 'gap':
    case 'seam':
      return null;
    default:
      return assertNever(selection);
  }
}

export type JoinCommand = Extract<Command, { readonly kind: 'joinEdges' | 'linkEdges' }>;

/**
 * What happens when a picked edge meets another one. A new copy has no place of its own to be linked from, so it always goes
 * to the edge.
 */
export const joinCommand = (
  fixed: EdgeRef,
  picked: PickedEdge,
  { linking, overlapping }: Switches,
): JoinCommand =>
  linking && 'tile' in picked
    ? { kind: 'linkEdges', link: { a: fixed, b: picked } }
    : { kind: 'joinEdges', fixed, moving: picked, mayOverlap: overlapping };

/** Why it would be refused. null if it wouldn't. */
export const problemWith = (index: DesignIndex, command: JoinCommand): CommandError | null =>
  command.kind === 'linkEdges' ? linkProblem(index, command.link) : joinProblem(index, command);

/** Edges of one group. */
export interface JoinableEdges {
  readonly group: Group;
  readonly edges: readonly PlacedEdge[];
}

/** What is known by now about the edges that a picked one can be joined to. */
export interface Fitting {
  readonly joinable: readonly JoinableEdges[];
  /** What is in the way of others. */
  readonly problems: ReadonlySet<CommandError['kind']>;
  readonly isComplete: boolean;
}

/** ms. So quick that it seems to be at once. Only groups with extremely long outlines take longer to go through. */
const AT_ONCE = 100;
/** ms. What is left after that is done in slices as long as this, so that there is time to draw in between. */
const SLICE = 10;

/**
 * Goes through all free edges for a picked one. Whether tiles would overlap takes a while to find out if two large groups have
 * long outlines. So the edges that are marked can come bit by bit, but whoever asks about a single one gets an answer at once.
 */
class Search {
  readonly key: readonly unknown[];
  readonly #index: DesignIndex;
  readonly #picked: PickedEdge;
  readonly #switches: Switches;
  /** All free ones. */
  readonly edges: readonly JoinableEdges[];
  readonly #problems = new Map<string, CommandError | null>();
  /** Those that nobody has looked at. The last one is next. */
  readonly #rest: EdgeRef[];
  readonly #listeners = new Set<() => void>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #fitting: Fitting | null = null;

  constructor(index: DesignIndex, picked: PickedEdge, switches: Switches) {
    this.key = [index, picked, switches];
    this.#index = index;
    this.#picked = picked;
    this.#switches = switches;
    this.edges = index.design.groups.map((group) => ({
      group,
      edges: freeEdges(index, index.tiles(group.id)),
    }));
    const all = this.edges.flatMap(({ group, edges }) =>
      edges.map(({ ref, line }) => ({ ref, middle: apply(group.toCanvas, midpoint(line)) })),
    );
    // The nearest ones first, unless it is an edge in the palette.
    const from = 'tile' in picked && hasEdge(index, picked) ? middleOf(index, picked) : null;
    this.#rest = (from ? sortedBy(all, ({ middle }) => -distance(middle, from)) : all).map(({ ref }) => ref);
  }

  /** Why the picked edge can't be joined to this one. null if it can. */
  problemWith(edge: EdgeRef): CommandError | null {
    const key = edgeKey(edge);
    const known = this.#problems.get(key);
    if (known !== undefined) return known;
    const problem = problemWith(this.#index, joinCommand(edge, this.#picked, this.#switches));
    this.#problems.set(key, problem);
    return problem;
  }

  /** Always the same object until more is known. */
  fitting(): Fitting {
    return this.#fitting ?? this.goOn(AT_ONCE);
  }

  goOn(ms: number): Fitting {
    const until = performance.now() + ms;
    // At least one each time, however slow the computer is.
    do {
      const edge = this.#rest.pop();
      if (edge) this.problemWith(edge);
    } while (this.#rest.length > 0 && performance.now() < until);
    const isKnownToFit = ({ ref }: PlacedEdge) => this.#problems.get(edgeKey(ref)) === null;
    const problems = [...this.#problems.values()].flatMap((problem) => problem?.kind ?? []);
    this.#fitting = {
      joinable: this.edges
        .map(({ group, edges }) => ({ group, edges: edges.filter(isKnownToFit) }))
        .filter(({ edges }) => edges.length > 0),
      problems: new Set(problems),
      isComplete: this.#rest.length === 0,
    };
    return this.#fitting;
  }

  /** It only goes on by itself while somebody wants to know. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    this.#continue();
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size > 0) return;
      clearTimeout(this.#timer);
      this.#timer = undefined;
    };
  };

  #continue(): void {
    if (this.#timer !== undefined || this.fitting().isComplete) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.goOn(SLICE);
      for (const listener of [...this.#listeners]) listener();
      if (this.#listeners.size > 0) this.#continue();
    });
  }
}

const middleOf = (index: DesignIndex, edge: EdgeRef): Point<'canvas'> =>
  apply(index.tile(edge.tile).group.toCanvas, midpoint(edgeInGroup(index, edge)));

/** The canvas, the bar and the tool ask for the same, and while there is a draft, some of them look at another design. */
let recent: readonly Search[] = [];

export function searchFor(...key: ConstructorParameters<typeof Search>): Search {
  const known = recent.find((search) => search.key.every((part, i) => part === key[i]));
  const search = known ?? new Search(...key);
  if (search !== recent[0]) recent = [search, ...recent.filter((other) => other !== search)].slice(0, 4);
  return search;
}

const NONE: Fitting = { joinable: [], problems: new Set(), isComplete: true };
const NEVER = () => () => {};

/** What to mark for a picked edge, if there is one. If that takes long, more comes bit by bit. */
export function useFitting(index: DesignIndex, picked: PickedEdge | null, switches: Switches): Fitting {
  const search = picked && searchFor(index, picked, switches);
  return useSyncExternalStore(search?.subscribe ?? NEVER, () => search?.fitting() ?? NONE);
}

/** All edges on the canvas that a picked one can be joined to, however long that takes. */
export const joinableEdges = (...asked: Parameters<typeof searchFor>): readonly JoinableEdges[] => {
  const search = searchFor(...asked);
  const fitting = search.fitting();
  return (fitting.isComplete ? fitting : search.goOn(Number.POSITIVE_INFINITY)).joinable;
};

/** What keeps a picked edge from being joined to any that is as long. null if one fits, or if there is none. */
export function whyNoneFits({
  joinable,
  problems,
}: Fitting): 'croppedAndLinked' | 'tilesWouldOverlap' | null {
  if (joinable.length > 0) return null;
  // Somebody can do something about a crop.
  if (problems.has('croppedAndLinked')) return 'croppedAndLinked';
  return problems.has('tilesWouldOverlap') ? 'tilesWouldOverlap' : null;
}

/** The nearest one within reach of a point that a picked edge can be joined to. It may not be marked yet. */
export function nearestJoinable(
  index: DesignIndex,
  picked: PickedEdge,
  switches: Switches,
  at: Point<'canvas'>,
  reach: number,
  /** Moves along with the picked edge. */
  own?: Group,
): EdgeRef | null {
  const search = searchFor(index, picked, switches);
  const others = search.edges.filter(({ group }) => group !== own);
  return nearestEdge(others, at, reach, (edge) => search.problemWith(edge) === null);
}

/** The one that is the nearest to a point, if any is within reach. */
export function nearestEdge(
  joinable: readonly JoinableEdges[],
  at: Point<'canvas'>,
  reach: number,
  fits: (edge: EdgeRef) => boolean = () => true,
): EdgeRef | null {
  let [nearest, toNearest]: [EdgeRef | null, number] = [null, reach];
  for (const { group, edges } of joinable) {
    const point = apply(invert(group.toCanvas), at);
    for (const { ref, line } of edges) {
      const far = distanceToSegment(point, line);
      if (far < toNearest && fits(ref)) [nearest, toNearest] = [ref, far];
    }
  }
  return nearest;
}
