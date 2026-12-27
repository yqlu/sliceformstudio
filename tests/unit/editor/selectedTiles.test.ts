import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, type TileId, tileDefId } from '../../../src/core/brand.ts';
import { seamAround } from '../../../src/core/commands/seam.ts';
import { identity } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import {
  afterDetaching,
  type SelectedGroup,
  selectedTiles,
  sharedDef,
  withTile,
} from '../../../src/editor/canvas/selectedTiles.ts';
import { NOTHING } from '../../../src/editor/store/mode.ts';
import { tilesLabel } from '../../../src/editor/text/names.ts';
import { groupAt, mustRun, tileAt } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { DESIGNS } from '../../support/recordings.ts';

const regular = (sides: number, name = `${sides}`): TileDef => ({
  id: tileDefId(name),
  shape: { kind: 'regular', sides },
  motif: { kind: 'none' },
});
const SQUARE = regular(4);
const start = (def: TileDef): Design =>
  mustRun(
    { ...EMPTY_DESIGN, palette: [def] },
    { kind: 'placeTile', def: def.id, at: identity() },
    idSource('first'),
  );
const ONE = start(SQUARE);
const TWO = mustRun(
  ONE,
  {
    kind: 'joinEdges',
    fixed: { tile: tileAt(ONE, 0, 0).id, edge: edgeIndex(0, 4) },
    moving: { def: SQUARE.id, edge: edgeIndex(2, 4) },
  },
  idSource('second'),
);

describe('one more tile', () => {
  const group = groupAt(TWO, 0);
  const [a, b] = [tileAt(TWO, 0, 0).id, tileAt(TWO, 0, 1).id];

  test('comes last, and goes again with the same click', () => {
    const none: SelectedGroup = { kind: 'group', group };
    const one = withTile(none, a);
    const two = withTile(one, b);
    expect(two.tiles).toEqual([a, b]);
    expect(withTile(two, a).tiles).toEqual([b]);
    expect(withTile(one, a).tiles).toEqual([]);
  });

  test('can only be selected by every click as long as there is one', () => {
    const several: SelectedGroup = { kind: 'group', group, tiles: [a], isSeveral: true };
    expect(withTile(several, b).isSeveral).toBe(true);
    expect(withTile(several, a).isSeveral).toBe(false);
    expect(withTile({ ...several, isSeveral: false }, b).isSeveral).toBe(false);
  });
});

test('a tile on its own counts as selected with its group', () => {
  const alone = selectedTiles(indexDesign(ONE), { kind: 'group', group: groupAt(ONE, 0) });
  expect(alone.map(({ id }) => id)).toEqual([tileAt(ONE, 0, 0).id]);
  expect(selectedTiles(indexDesign(TWO), { kind: 'group', group: groupAt(TWO, 0) })).toEqual([]);
});

test('tiles are called by their name if they have one in common', () => {
  const palette = [SQUARE, regular(12, 'a'), regular(12, 'b'), regular(16)] as const;
  const [square, first, , many] = palette;
  const label = (count: number, def?: TileDef) => tilesLabel({ palette }, count, def);
  expect(label(1, square)).toBe('Square');
  expect(label(3, square)).toBe('3 squares');
  expect(label(1, first)).toBe('Dodecagon 1');
  expect(label(3, first)).toBe('3 dodecagons');
  expect(label(1, many)).toBe('16-gon');
  expect(label(3, many)).toBe('3 tiles');
  expect(label(3)).toBe('3 tiles');
});

test('only what is detached comes off, and what touches in there stays joined', () => {
  const designs = DESIGNS.map(openExact).filter(({ groups }) => groups.some(({ tiles }) => tiles.length > 3));
  fc.assert(
    fc.property(fc.nat(), fc.nat(), fc.array(fc.nat(), { minLength: 1, maxLength: 6 }), (d, g, picks) => {
      const design = defined(designs[d % designs.length], 'design');
      const { id: group } = defined(design.groups[g % design.groups.length], 'group');
      const index = indexDesign(design);
      const all = index.tiles(group).map(({ id }) => id);
      const tiles = [...new Set(picks.map((pick) => defined(all[pick % all.length], 'tile')))];
      const seam = seamAround(index, tiles);
      if (!seam) {
        // They are the whole group, or only a link connects them to it.
        const borders = index
          .joins(group)
          .filter(({ a, b }) => tiles.includes(a.tile) !== tiles.includes(b.tile));
        expect(borders).toEqual([]);
        return;
      }
      const edges = seam.joins.map(({ a }) => a);
      const after = indexDesign(mustRun(design, { kind: 'breakSeam', edges }, idSource('part')));
      const groupOf = (tile: TileId) => after.tile(tile).group.id;
      const pieces = new Set(tiles.map(groupOf));
      for (const tile of all) expect(pieces.has(groupOf(tile))).toBe(tiles.includes(tile));
      for (const { a, b } of index.joins(group)) {
        const areTogether = tiles.includes(a.tile) === tiles.includes(b.tile);
        expect(groupOf(a.tile) === groupOf(b.tile)).toBe(areTogether);
      }
      const [piece] = pieces;
      expect(afterDetaching(after, tiles)).toEqual(
        pieces.size > 1 ? NOTHING : { kind: 'group', group: piece, tiles: tiles.length === 1 ? tiles : [] },
      );
      if (pieces.size === 1 && tiles.length === 1)
        expect(
          sharedDef(selectedTiles(after, { kind: 'group', group: defined(piece, 'piece') })),
        ).toBeDefined();
    }),
    { numRuns: 300 },
  );
});
