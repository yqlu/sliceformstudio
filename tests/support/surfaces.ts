import { defined, groupId, type TileId } from '../../src/core/brand.ts';
import { measuredGroup } from '../../src/core/commands/changeGroup.ts';
import { exactIfPossible } from '../../src/core/commands/exactGroups.ts';
import { apply, compose, rotation, translation } from '../../src/core/geometry/space.ts';
import type { Design, Group, Join } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { changeTiles } from '../../src/core/model/group.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { shownStrips } from './paint.ts';

/** Some of the first tiles of a group that hang together, about half of them. */
function halfOf(design: Design, group: Group): ReadonlySet<TileId> {
  const joins = indexDesign(design).joins(group.id);
  const half = new Set([defined(group.tiles[0], 'tile').id]);
  for (const tile of half) {
    for (const { a, b } of joins) {
      if (half.size >= group.tiles.length / 2) return half;
      if (a.tile === tile) half.add(b.tile);
      if (b.tile === tile) half.add(a.tile);
    }
  }
  return half;
}

/**
 * The same surface as another net: half of its tiles are far away, turned, and linked where they were joined. The other half
 * can hang together by links only, because nobody looks whether it does.
 */
export function asOtherNet(design: Design): Design {
  const [group] = design.groups;
  if (!group || group.tiles.length < 2) throw new Error('Nothing to cut');
  const index = indexDesign(design);
  const half = halfOf(design, group);
  const isIn = ({ a, b }: Join) => half.has(a.tile) && half.has(b.tile);
  const isOut = ({ a, b }: Join) => !half.has(a.tile) && !half.has(b.tile);
  const part = (isPart: (join: Join) => boolean, isOwn: (tile: TileId) => boolean): Group => {
    const own = <T extends { readonly id: TileId }>(tiles: readonly T[]) =>
      tiles.filter(({ id }) => isOwn(id));
    if (group.kind === 'exact') return changeTiles(group, own);
    const measured = measuredGroup(index, group.id);
    const cut = { ...measured, tiles: own(measured.tiles), joins: measured.joins.filter(isPart) };
    return exactIfPossible(cut, design.palette);
  };
  const stays = part(isIn, (tile) => half.has(tile));
  const leaves = part(isOut, (tile) => !half.has(tile));
  const away = compose(translation<'canvas'>(1700, -300), rotation<'canvas'>(1));
  const links = index.joins(group.id).filter((join) => !isIn(join) && !isOut(join));
  return {
    ...design,
    groups: [
      stays,
      { ...leaves, id: groupId('other half'), toCanvas: compose(away, leaves.toCanvas) },
      ...design.groups.slice(1),
    ],
    links: [...design.links, ...links],
  };
}

const rounded = (lengths: readonly (readonly number[])[]): readonly (readonly string[])[] =>
  lengths.map((part) => part.map((length) => length.toFixed(3)));

/**
 * The strips by the strands that they run through, whatever their order and direction and where they start: with their color,
 * and their lengths unless they are loops, which can be cut open anywhere.
 */
export function stripsByStrands(design: Design): ReadonlyMap<string, unknown> {
  return new Map(
    shownStrips(design)
      .map(({ strip, strands, color }) => {
        const [there, back] = [
          rounded(strip.lengths),
          rounded(strip.lengths.map((part) => part.toReversed())),
        ];
        const names = strands.map(({ tile, strand, part }) => `${tile}/${strand}/${part ?? ''}`);
        const lengths = [there, back.toReversed()].map((all) => JSON.stringify(all)).sort()[0];
        const total = strip.lengths.flat().length;
        return [
          names.sort().join(' '),
          { color, closed: strip.closed, lengths: strip.closed ? total : lengths },
        ] as const;
      })
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

export const conflictCount = (design: Design): number =>
  traceDesign(design).reduce((sum, { conflicts }) => sum + conflicts.length, 0);

/** The strips and their colors by where they are on the canvas, so that designs with other ids can be compared. */
export function stripsByPlace(design: Design): readonly string[] {
  const index = indexDesign(design);
  // Not right between two numbers, where the last bit would decide.
  const short = (value: number) => (Math.round(10 * value + 0.0123) / 10 + 0).toFixed(1);
  return shownStrips(design)
    .map(({ group, strip, color }) => {
      const corners = strip.path.flatMap(({ strand: { tile, strand }, reversed }) => {
        const { vertices } = defined(group.strands.get(tile)?.[strand], 'strand');
        const placed = vertices.map((vertex) => apply(index.toCanvas(index.tile(tile)), vertex));
        return reversed ? placed.toReversed() : placed;
      });
      const line = corners.map(({ x, y }) => `${short(x)},${short(y)}`);
      const [there, back] = [line.join(' '), line.toReversed().join(' ')];
      // A loop can be cut open anywhere.
      const course = strip.closed ? line.toSorted().join(' ') : [there, back].sort()[0];
      return `${color ?? 'none'}: ${course}`;
    })
    .sort();
}
