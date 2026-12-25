import { describe, expect, test } from 'vitest';
import { defined, type TileId } from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import { rebuild } from '../support/commands.ts';
import { expectNear, idSource, openCorpus, openExact } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';

/** px */
const toleranceFor = (name: string): number =>
  // Typed tiles that don't fit: joined corners in the file are up to 1.2 px apart.
  name === 'old/irregular_v02' ? 0.05 : 0.01;

const joinsOf = (design: Design, name: (tile: TileId) => TileId): readonly string[] =>
  design.groups
    .flatMap((group) => indexDesign(design).joins(group.id))
    .map(({ a, b, planar }) => {
      const ends = [a, b].map(({ tile, edge }) => `${name(tile)}/${edge}`).sort();
      return `${ends.join(' ')} ${planar}`;
    })
    .sort();

describe.each([
  { positions: 'measured', open: (name: string) => openCorpus(name).design },
  { positions: 'exact', open: openExact },
])('joining tiles from the palette one by one makes the design with $positions positions', ({ open }) => {
  test.each(DESIGNS)('%s', (name) => {
    const design = open(name);
    const { design: again, copies } = rebuild(design, idSource('new'));
    const [index, indexAgain] = [indexDesign(design), indexDesign(again)];
    const copyOf = (tile: TileId) => defined(copies.get(tile), 'copy');

    const summary = ({ groups }: Design) => groups.map(({ kind, tiles }) => [kind, tiles.length]);
    expect(summary(again)).toEqual(summary(design));
    for (const tile of design.groups.flatMap((group) => index.tiles(group.id))) {
      const copy = indexAgain.tile(copyOf(tile.id));
      for (const vertex of shapeVertices(tile.def.shape)) {
        const wanted = apply(index.toCanvas(tile), vertex);
        const got = apply(indexAgain.toCanvas(copy), vertex);
        const away = Math.hypot(got.x - wanted.x, got.y - wanted.y);
        expectNear(away, 0, toleranceFor(name), `tile ${tile.position}`);
      }
    }
    expect(joinsOf(again, (tile) => tile)).toEqual(joinsOf(design, copyOf));
  });
});
