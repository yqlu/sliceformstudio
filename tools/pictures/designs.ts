import { readFileSync } from 'node:fs';
import { defined, degrees, edgeIndex, type TileDefId, type TileId, tileDefId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { executeAll } from '../../src/core/commands/execute.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { identity, rotation } from '../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { changeTiles } from '../../src/core/model/group.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';

// Designs for single pictures that would take many clicks to make.

let made = 0;
const newId = (): string => `made-${made++}`;

/** The text of a file, for EditorPage.openText. */
export const fileOf = (design: Design): string => saveDesign(design, identity());

/** `path` is that of a design of the site, for example "gallery/festival". */
export function siteDesign(path: string): Design {
  const opened = openDesign(readFileSync(`static/slfm_files/${path}.slfm`, 'utf8'), newId);
  if (!opened.ok) throw new Error(`${path} doesn’t open`);
  return opened.value;
}

function changed(design: Design, command: Command): Design {
  const next = executeAll(design, [command], newId);
  if (!next.ok) throw new Error(`Not possible: ${next.error.kind}`);
  return next.value;
}

/** Where the edges of an octagon are that stands on one of them. */
const SIDES = { bottom: 0, left: 2, top: 4, right: 6, bottomRight: 7 } as const;

/** Two rows of octagons with a star for each angle, and inferred squares between them. */
export function rowsOfStars(angles: readonly number[]): Design {
  const square = tileDefId('square');
  const octagons = angles.map((angle, i) => ({
    id: tileDefId(`octagon ${i}`),
    shape: { kind: 'regular', sides: 8 } as const,
    motif: { kind: 'star', angle: degrees(angle), depth: 2 } as const,
  }));
  const [first, ...others] = octagons;
  const palette = [
    ...octagons,
    { id: square, shape: { kind: 'regular', sides: 4 }, motif: { kind: 'infer' } },
  ] as const;
  let design: Design = { ...EMPTY_DESIGN, palette };
  const newest = (): TileId => defined(design.groups[0]?.tiles.at(-1), 'new tile').id;
  const attach = (tile: TileId, side: keyof typeof SIDES, def: TileDefId, own: number): TileId => {
    const fixed = { tile, edge: edgeIndex(SIDES[side], 8) };
    design = changed(design, { kind: 'joinEdges', fixed, moving: { def, edge: edgeIndex(own, 8) } });
    return newest();
  };
  design = changed(design, { kind: 'placeTile', def: defined(first, 'angle').id, at: identity() });
  const top = [newest()];
  for (const { id } of others) top.push(attach(defined(top.at(-1), 'octagon'), 'right', id, SIDES.left));
  for (const [i, { id }] of octagons.entries()) attach(defined(top[i], 'octagon'), 'bottom', id, SIDES.top);
  for (const tile of top.slice(0, -1)) attach(tile, 'bottomRight', square, 0);
  return design;
}

/** A tiling to start with, with only its regular tiles. The others are gone from the palette too. */
export function withoutFillers(name: string): Design {
  const design = siteDesign(`starter/${name}`);
  const palette = design.palette.filter(({ shape }) => shape.kind === 'regular');
  const isLeft = new Set(palette.map(({ id }) => id));
  const groups = design.groups.map((group) =>
    changeTiles(group, (tiles) => tiles.filter(({ def }) => isLeft.has(def))),
  );
  return { ...design, palette, groups };
}

/** One fifth of the Penrose tiling that a design can start with, without motifs. Four copies of it make the rest. */
export function fifthOfPenrose(): Design {
  const design = siteDesign('starter/kitesdarts');
  const index = indexDesign(design);
  const places = allTiles(index).map((tile) => ({ id: tile.id, at: index.toCanvas(tile) }));
  const middleOf = (of: 'e' | 'f') => places.reduce((sum, { at }) => sum + at[of], 0) / places.length;
  const [x, y] = [middleOf('e'), middleOf('f')];
  const isInFifth = new Map(
    places.map(({ id, at }) => {
      // Clockwise from the top.
      const angle = (Math.atan2(at.e - x, y - at.f) * 180) / Math.PI;
      return [id, angle > -36.5 && angle < 35.5];
    }),
  );
  const [group] = design.groups;
  return {
    ...design,
    palette: design.palette.map((def) => ({ ...def, motif: { kind: 'none' } })),
    groups: [changeTiles(defined(group, 'group'), (tiles) => tiles.filter(({ id }) => isInFifth.get(id)))],
  };
}

/**
 * Three quarters of a ring, from five tiles that turn by 54 degrees each. Two of these make one and a half turns, and the
 * second turn is a third of a tile further on than the first, so that both can be seen.
 */
export function threeQuartersOfRing(): Design {
  // Edge 0 is at the inside of the ring, and the edges 1 and 3 are at the ends of a tile.
  const typed = { lengths: '[1, 1.5, 1 + 3*cos(63), 1.5]', angles: '[117, 63, 63, 117]' };
  const tile = typedTileDef(typed, newId);
  if (!tile.ok) throw new Error(`The tile can’t be made: ${tile.error.kind}`);
  const def = tile.value;
  let design: Design = { ...EMPTY_DESIGN, palette: [def] };
  // The open quarter is on the right.
  design = changed(design, { kind: 'placeTile', def: def.id, at: rotation((-153 * Math.PI) / 180) });
  for (let count = 1; count < 5; count++) {
    const last = defined(design.groups[0]?.tiles.at(-1), 'last tile').id;
    const fixed = { tile: last, edge: edgeIndex(1, 4) };
    design = changed(design, { kind: 'joinEdges', fixed, moving: { def: def.id, edge: edgeIndex(3, 4) } });
  }
  return design;
}
