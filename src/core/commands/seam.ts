import { defined, edgeIndex, type GroupId, type TileId } from '../brand.ts';
import { EDGE_UNIT, sortedBy } from '../geometry/numeric.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { add, direction, distance, type Line, midpoint, norm, scale, subtract } from '../geometry/vector.ts';
import type { EdgeRef, Join } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, edgeKey } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';

/** Joins that separate the tiles of a group into parts. */
export interface Seam {
  readonly joins: readonly Join[];
  /** The largest first. Every join of the seam has another part on each side. */
  readonly parts: readonly ReadonlySet<TileId>[];
}

/**
 * The seam through some joined edges of one group: only those if they are enough, and otherwise the shortest way from one to
 * the next, and straight on to the outline at both ends. `docs/editor.md` has the rules. null if there is no such seam, or if
 * nothing is picked.
 */
export function seamThrough(index: DesignIndex, picked: readonly EdgeRef[]): Seam | null {
  const [first] = picked;
  if (!first || !index.hasTile(first.tile)) return null;
  const net = netOf(index, index.tile(first.tile).group.id);
  const ways = picked.flatMap((edge) => net.wayAt(edge) ?? []);
  if (ways.length < picked.length) return null;
  const literal = seamOf(net, ways, ways);
  if (literal) return literal;
  const completed = complete(net, ways);
  return seamOf(net, completed, ways) ?? seamOf(net, withBranches(net, completed, ways), ways);
}

/** The parts of a group without some of its joins. null if one of those still has the same part on both sides. */
export function partsWithout(
  index: DesignIndex,
  group: GroupId,
  joins: readonly Join[],
): readonly ReadonlySet<TileId>[] | null {
  const net = netOf(index, group);
  const ways = joins.flatMap(({ a }) => net.wayAt(a) ?? []);
  return seamOf(net, ways, ways)?.parts ?? null;
}

/** null if one of the wanted joins still has the same part on both sides. Others like that are left out. */
function seamOf(net: Net, ways: readonly Way[], wanted: readonly Way[]): Seam | null {
  const { cut, parts } = cutAlong(net, ways);
  return wanted.every((way) => cut.has(way)) ? { joins: [...cut].map(({ join }) => join), parts } : null;
}

/** The parts of a group without some of its joins, and those of them that really have another part on each side. */
function cutAlong(net: Net, ways: readonly Way[]): Pick<Seam, 'parts'> & { readonly cut: ReadonlySet<Way> } {
  const cut = new Set(ways);
  const partOf = new Map<TileId, ReadonlySet<TileId>>();
  const parts = net.tiles.flatMap((tile) => {
    if (partOf.has(tile)) return [];
    const part = new Set([tile]);
    // A Set can grow while it is being walked, and new members are visited too.
    for (const next of part) {
      partOf.set(next, part);
      for (const { way, tile: other } of net.around(next)) if (!cut.has(way)) part.add(other);
    }
    return [part];
  });
  const separates = ({ join: { a, b } }: Way) => partOf.get(a.tile) !== partOf.get(b.tile);
  return { cut: new Set([...cut].filter(separates)), parts: sortedBy(parts, ({ size }) => -size) };
}

/** A corner of tiles in the middle of a group or on its outline, or a gap with all of its corners. */
type Node = number;

/** A joined edge, as a piece of the way that a seam takes. */
interface Way {
  readonly join: Join;
  readonly line: Line<'group'>;
  readonly ends: readonly [Node, Node];
}

/** All edges that a seam of a group can run along. */
class Net {
  readonly tiles: readonly TileId[];
  readonly outline: readonly Line<'group'>[];
  readonly #ways = new Map<string, Way>();
  readonly #from = new Map<Node, Way[]>();
  readonly #around = new Map<TileId, { readonly way: Way; readonly tile: TileId }[]>();
  /** Where the corners on the outline are. The other nodes aren't in here. */
  readonly #onOutline = new Map<Node, Point<'group'>>();

  constructor(index: DesignIndex, group: GroupId) {
    const tiles = index.tiles(group);
    this.tiles = tiles.map(({ id }) => id);
    const corners = new Circles();
    const endsOf = ({ tile, edge }: EdgeRef): readonly [string, string] => {
      const count = shapeEdges(index.tile(tile).def.shape).length;
      return [`${tile}/${edge}`, `${tile}/${edgeIndex(edge + 1, count)}`];
    };
    const joins = index.joins(group);
    for (const { a, b } of joins) {
      const [[from, to], [end, start]] = [endsOf(a), endsOf(b)];
      corners.merge(from, start);
      corners.merge(to, end);
    }
    // By the joins and not by where they are, so that it makes no difference whether a group is exact.
    const free = tiles.flatMap(({ id, def }) =>
      shapeEdges(def.shape).flatMap((_, i, { length }) => {
        const edge = { tile: id, edge: edgeIndex(i, length) };
        return index.partner(edge)?.isLink === false
          ? []
          : [{ line: edgeInGroup(index, edge), ends: endsOf(edge) }];
      }),
    );
    const borders = new Circles();
    for (const { ends } of free) borders.merge(corners.of(ends[0]), corners.of(ends[1]));
    const [leftmost] = sortedBy(free, ({ line: [from, to] }) => Math.min(from.x, to.x));
    const outside = leftmost && borders.of(corners.of(leftmost.ends[0]));
    const nodes = new Map<string, Node>();
    const nodeOf = (corner: string): Node => {
      const name = corners.of(corner);
      const border = borders.of(name);
      const own = border === outside ? name : border;
      const node = nodes.get(own) ?? nodes.size;
      nodes.set(own, node);
      return node;
    };
    const outer = free.filter(({ ends }) => borders.of(corners.of(ends[0])) === outside);
    this.outline = outer.map(({ line }) => line);
    for (const { line, ends } of outer) this.#onOutline.set(nodeOf(ends[0]), line[0]);
    for (const join of joins) {
      const [from, to] = endsOf(join.a);
      const way: Way = { join, line: edgeInGroup(index, join.a), ends: [nodeOf(from), nodeOf(to)] };
      this.#ways.set(edgeKey(join.a), way);
      this.#ways.set(edgeKey(join.b), way);
      for (const end of new Set(way.ends)) addTo(this.#from, end, way);
      addTo(this.#around, join.a.tile, { way, tile: join.b.tile });
      addTo(this.#around, join.b.tile, { way, tile: join.a.tile });
    }
  }

  wayAt(edge: EdgeRef): Way | undefined {
    return this.#ways.get(edgeKey(edge));
  }
  around(tile: TileId): readonly { readonly way: Way; readonly tile: TileId }[] {
    return this.#around.get(tile) ?? [];
  }
  from(node: Node): readonly Way[] {
    return this.#from.get(node) ?? [];
  }
  /** null for a node that isn't on the outline. */
  placeOnOutline(node: Node): Point<'group'> | null {
    return this.#onOutline.get(node) ?? null;
  }
}

/** Neither where a group is nor what its motifs are makes a difference, so a net is kept until its tiles or joins change. */
const nets = new WeakMap<readonly unknown[], { readonly joins: readonly Join[]; readonly net: Net }>();

function netOf(index: DesignIndex, id: GroupId): Net {
  const { tiles } = index.group(id);
  const joins = index.joins(id);
  const before = nets.get(tiles);
  const isSame =
    before &&
    before.joins.length === joins.length &&
    before.joins.every((join, i) => isSameJoin(join, joins[i]));
  if (isSame) return before.net;
  const net = new Net(index, id);
  nets.set(tiles, { joins, net });
  return net;
}
const isSameJoin = (a: Join, b: Join | undefined): boolean =>
  a === b || (b !== undefined && edgeKey(a.a) === edgeKey(b.a) && edgeKey(a.b) === edgeKey(b.b));

const addTo = <K, V>(lists: Map<K, V[]>, key: K, item: V): void => {
  const list = lists.get(key);
  if (list) list.push(item);
  else lists.set(key, [item]);
};

/** Names that stand for the same thing, in circles that grow together. */
class Circles {
  readonly #next = new Map<string, string>();
  /** One name for the whole circle. */
  of(name: string): string {
    let last = name;
    for (let next = this.#next.get(last); next !== undefined; next = this.#next.get(last)) last = next;
    if (last !== name) this.#next.set(name, last);
    return last;
  }
  merge(a: string, b: string): void {
    const [from, to] = [this.of(a), this.of(b)];
    if (from !== to) this.#next.set(from, to);
  }
}

/** A picked edge and the direction in which the seam runs along it. */
interface Leg {
  readonly way: Way;
  readonly isTurned: boolean;
}
const nodesOf = ({ way: { ends }, isTurned }: Leg): readonly [Node, Node] =>
  isTurned ? [ends[1], ends[0]] : ends;
const lineOf = ({ way: { line }, isTurned }: Leg): Line<'group'> => (isTurned ? [line[1], line[0]] : line);

/** All that a seam needs besides the picked edges. */
function complete(net: Net, picked: readonly Way[]): readonly Way[] {
  const chains = chainsOf(net, picked);
  const taken = new Set(picked.flatMap(({ ends }) => ends));
  const found: Way[] = [...picked];
  const follow = (ways: readonly Way[] | null) => {
    for (const way of ways ?? []) {
      found.push(way);
      for (const end of way.ends) taken.add(end);
    }
  };
  for (const legs of chains) {
    legs.forEach((leg, i) => {
      const before = legs[i - 1];
      if (before) follow(wayBetween(net, before, leg, taken));
    });
  }
  // Ways between the picked edges come first, so that no end gets in their way.
  for (const legs of chains) {
    const [first, last] = [defined(legs[0], 'first leg'), defined(legs.at(-1), 'last leg')];
    // They have come around to where they began.
    if (legs.length > 1 && nodesOf(first)[0] === nodesOf(last)[1]) continue;
    follow(wayOut(net, nodesOf(last)[1], lineOf(last), taken));
    const [to, from] = lineOf(first);
    follow(wayOut(net, nodesOf(first)[0], [from, to], taken));
  }
  return found;
}

/**
 * Where a seam would have to cross itself to get to an edge, that has a branch instead: the shortest ways from both of its ends
 * to the seam or to the outline. The group falls into more parts then.
 */
function withBranches(net: Net, ways: readonly Way[], picked: readonly Way[]): readonly Way[] {
  const found = new Set(cutAlong(net, ways).cut);
  const taken = new Set([...found].flatMap(({ ends }) => ends));
  const isEnd = (node: Node) => taken.has(node) || net.placeOnOutline(node) !== null;
  for (const way of picked) {
    if (found.has(way)) continue;
    const [from, to] = way.ends;
    const first = wayToEnd(net, from, isEnd, new Set([to]));
    const isPassed = new Set(first.flatMap(({ ends }) => ends).filter((node) => !isEnd(node)));
    const branch = [way, ...first, ...wayToEnd(net, to, isEnd, new Set([from, ...isPassed]))];
    for (const part of branch) {
      found.add(part);
      for (const end of part.ends) taken.add(end);
    }
  }
  return [...found];
}

function wayToEnd(
  net: Net,
  from: Node,
  isEnd: (node: Node) => boolean,
  taken: ReadonlySet<Node>,
): readonly Way[] {
  if (isEnd(from)) return [];
  const steps = walk(net, from, { taken, isEnd });
  const [nearest] = sortedBy(
    [...steps].filter(([node]) => isEnd(node)),
    ([, { length }]) => length,
  );
  return (nearest && pathTo(steps, nearest[0])) ?? [];
}

/** The picked edges in the order in which a seam runs through them. Those that nothing leads to have seams of their own. */
function chainsOf(net: Net, picked: readonly Way[]): readonly (readonly Leg[])[] {
  const chains: (readonly Way[])[] = [];
  for (const way of picked) {
    let best: { readonly chain: number; readonly ways: readonly Way[]; readonly longer: number } | null =
      null;
    for (const [chain, ways] of chains.entries()) {
      const { length } = legsThrough(net, ways);
      for (let at = 0; at <= ways.length; at++) {
        const more = [...ways.slice(0, at), way, ...ways.slice(at)];
        const longer = legsThrough(net, more).length - length;
        if (longer < (best?.longer ?? Number.POSITIVE_INFINITY)) best = { chain, ways: more, longer };
      }
    }
    if (best) chains[best.chain] = best.ways;
    else chains.push([way]);
  }
  return chains.map((ways) => legsThrough(net, ways).legs);
}

interface Legs {
  readonly legs: readonly Leg[];
  /** px, of the ways between them. */
  readonly length: number;
}

/** In which direction to run along each edge, so that the ways between them are the shortest. */
function legsThrough(net: Net, ways: readonly Way[]): Legs {
  let best: readonly Legs[] = [{ legs: [], length: 0 }];
  for (const way of ways) {
    best = [false, true].map((isTurned) => {
      const leg = { way, isTurned };
      const all = best.map(({ legs, length }): Legs => {
        const before = legs.at(-1);
        const between = before ? lengthBetween(net, nodesOf(before)[1], nodesOf(leg)[0]) : 0;
        return { legs: [...legs, leg], length: length + between };
      });
      return shortest(all);
    });
  }
  return shortest(best);
}
const shortest = (all: readonly Legs[]): Legs => all.reduce((a, b) => (b.length < a.length ? b : a));

const lengths = new WeakMap<Net, Map<Node, ReadonlyMap<Node, Step>>>();

/** px. Not along the outline, because a seam ends where it gets there. */
function lengthBetween(net: Net, from: Node, to: Node): number {
  if (net.placeOnOutline(from) || net.placeOnOutline(to)) return from === to ? 0 : Number.POSITIVE_INFINITY;
  const known = lengths.get(net) ?? new Map<Node, ReadonlyMap<Node, Step>>();
  lengths.set(net, known);
  const steps = known.get(from) ?? walk(net, from);
  known.set(from, steps);
  return steps.get(to)?.length ?? Number.POSITIVE_INFINITY;
}

/** Around everything that the seam runs along already, if that is possible. */
function wayBetween(net: Net, before: Leg, next: Leg, taken: ReadonlySet<Node>): readonly Way[] | null {
  const [from, to] = [nodesOf(before)[1], nodesOf(next)[0]];
  if (from === to) return [];
  const beside = besideLine([lineOf(before)[1], lineOf(next)[0]]);
  const isInWay = new Set([...taken].filter((node) => node !== to));
  return pathTo(walk(net, from, { beside, taken: isInWay }), to) ?? pathTo(walk(net, from, { beside }), to);
}

/** From the end of a line to the outline, as straight on as the edges go. */
function wayOut(net: Net, from: Node, line: Line<'group'>, taken: ReadonlySet<Node>): readonly Way[] | null {
  if (net.placeOnOutline(from)) return [];
  const goal = exitOf(net, line);
  const steps = walk(net, from, { beside: besideLine([line[1], goal]), taken });
  const exits = [...steps].flatMap(([node, { length }]) => {
    const place = net.placeOnOutline(node);
    return place ? [{ node, far: distance(place, goal), length }] : [];
  });
  const [nearest] = exits.sort((a, b) => (Math.abs(a.far - b.far) < 1 ? a.length - b.length : a.far - b.far));
  return nearest ? pathTo(steps, nearest.node) : null;
}

/** Where a line meets the outline if it goes straight on. */
function exitOf(net: Net, line: Line<'group'>): Point<'group'> {
  const [, end] = line;
  const along = direction(line);
  const reach = Math.max(...net.outline.flat().map((corner) => distance(corner, end))) + EDGE_UNIT;
  const ray: Line<'group'> = [end, add(end, scale(along, reach / norm(along)))];
  const meetings = net.outline.flatMap((edge) => intersect(ray, edge) ?? []);
  const [first] = sortedBy(
    meetings.filter(({ t }) => t > 0),
    ({ t }) => t,
  );
  return first?.point ?? ray[1];
}

interface Step {
  /** null where it begins. */
  readonly way: Way | null;
  readonly before: Node;
  /** px. */
  readonly length: number;
}

/**
 * Of the length of an edge, for each edge unit that it is away from a straight line. So little that it only decides between
 * ways that are equally short.
 */
const ASIDE = 1e-4;

/** How much longer a way counts because it isn't on a line. */
const besideLine =
  ([from, to]: Line<'group'>) =>
  (line: Line<'group'>): number => {
    const along = subtract(to, from);
    const away = subtract(midpoint(line), from);
    const size = norm(along);
    const far = size === 0 ? norm(away) : Math.abs(along.x * away.y - along.y * away.x) / size;
    return (ASIDE * norm(direction(line)) * far) / EDGE_UNIT;
  };

interface WalkOptions {
  /** How much longer an edge counts than it is. */
  readonly beside?: (line: Line<'group'>) => number;
  /** Not to be used. */
  readonly taken?: ReadonlySet<Node>;
  /** Where a way can only end. The outline, if left out. */
  readonly isEnd?: (node: Node) => boolean;
}

/** The shortest ways from a node to all others that can be reached. */
function walk(
  net: Net,
  from: Node,
  {
    beside = () => 0,
    taken = new Set(),
    isEnd = (node) => net.placeOnOutline(node) !== null,
  }: WalkOptions = {},
): ReadonlyMap<Node, Step> {
  const steps = new Map<Node, Step>([[from, { way: null, before: from, length: 0 }]]);
  const done = new Set<Node>();
  const waiting = new Waiting();
  waiting.add(from, 0);
  for (let node = waiting.next(); node !== null; node = waiting.next()) {
    if (done.has(node)) continue;
    done.add(node);
    if (node !== from && isEnd(node)) continue;
    const { length } = defined(steps.get(node), 'step');
    for (const way of net.from(node)) {
      const [a, b] = way.ends;
      const to = a === node ? b : a;
      if (done.has(to) || taken.has(to)) continue;
      const further = length + norm(direction(way.line)) + beside(way.line);
      if (further >= (steps.get(to)?.length ?? Number.POSITIVE_INFINITY)) continue;
      steps.set(to, { way, before: node, length: further });
      waiting.add(to, further);
    }
  }
  return steps;
}

function pathTo(steps: ReadonlyMap<Node, Step>, goal: Node): readonly Way[] | null {
  let step = steps.get(goal);
  if (!step) return null;
  const path: Way[] = [];
  while (step?.way) {
    path.push(step.way);
    step = steps.get(step.before);
  }
  return path;
}

/** Nodes by how far away they are. A list that is sorted every time would be slow in large designs. */
class Waiting {
  /** A heap: none is nearer than the one at half its place. */
  readonly #heap: { readonly node: Node; readonly length: number }[] = [];

  add(node: Node, length: number): void {
    const heap = this.#heap;
    let at = heap.push({ node, length }) - 1;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if ((heap[above]?.length ?? 0) <= length) break;
      this.#swap(at, above);
      at = above;
    }
  }

  /** Takes the nearest one out. */
  next(): Node | null {
    const heap = this.#heap;
    const [first] = heap;
    const last = heap.pop();
    if (!first || !last) return null;
    if (heap.length === 0) return first.node;
    heap[0] = last;
    for (let at = 0; ; ) {
      const [left, right] = [2 * at + 1, 2 * at + 2];
      const lengthAt = (place: number) => heap[place]?.length ?? Number.POSITIVE_INFINITY;
      const nearer = lengthAt(right) < lengthAt(left) ? right : left;
      if (lengthAt(nearer) >= lengthAt(at)) return first.node;
      this.#swap(at, nearer);
      at = nearer;
    }
  }

  #swap(a: number, b: number): void {
    const [first, second] = [this.#heap[a], this.#heap[b]];
    if (first && second) [this.#heap[a], this.#heap[b]] = [second, first];
  }
}
