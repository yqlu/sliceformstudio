import { degrees, edgeIndex, tileDefId, tileId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { execute } from '../../../src/core/commands/execute.ts';
import { compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import { savedText } from '../../support/savedFile.ts';

const regular = (sides: number): TileDef => ({
  id: tileDefId(`${sides} sides`),
  shape: { kind: 'regular', sides },
  motif: { kind: 'hankin', angle: degrees(60), offset: 0 },
});
/** Its sides are 50 px long at 1:1, like those of all regular tiles. */
export const SQUARE = regular(4);
export const TRIANGLE = regular(3);
export const DECAGON = regular(10);
export const NONAGON = regular(9);
export const OCTADECAGON = regular(18);
const SIDE = { integer: 1, cosines: [], denominator: 1 };
/** Closes the gap between two nonagons and two 18-gons. Half a turn is all that it can be turned by there. */
export const STAR: TileDef = {
  id: tileDefId('star'),
  shape: {
    kind: 'exact',
    angles: [3, 10, 3, 11, 3, 10, 3, 11].map((num) => (num === 3 ? { num: 1, den: 3 } : { num, den: 9 })),
    lengths: Array.from({ length: 8 }, () => SIDE),
  },
  motif: { kind: 'none' },
};
/** With sides of 100 and 50 px. Edge 0 is a long one. */
export const RECTANGLE: TileDef = {
  id: tileDefId('rectangle'),
  shape: {
    kind: 'measured',
    vertices: [
      { x: -50, y: -25 },
      { x: 50, y: -25 },
      { x: 50, y: 25 },
      { x: -50, y: 25 },
    ],
  },
  motif: { kind: 'none' },
};

/** A tile with its middle at a place in px on the canvas, turned clockwise by some degrees. */
export const place = ({ id }: TileDef, x: number, y: number, turn = 0): Command => ({
  kind: 'placeTile',
  def: id,
  at: compose(translation<'canvas'>(x, y), rotation<'group', 'canvas'>((turn * Math.PI) / 180)),
});

/** A design with these tiles, after some commands. */
export function design(palette: readonly TileDef[], ...commands: readonly Command[]): Design {
  let next = 0;
  return commands.reduce<Design>(
    (before, command) => {
      const result = execute(before, command, () => `made${next++}`);
      if (!result.ok) throw new Error(`${command.kind} was refused: ${result.error.kind}`);
      return result.value;
    },
    { ...EMPTY_DESIGN, palette },
  );
}

/** The text of a file with such a design. */
export const designText = (...made: Parameters<typeof design>): string => savedText(design(...made));

/** Edges of a square that isn't turned. */
export const [BOTTOM, LEFT, TOP, RIGHT] = [0, 1, 2, 3] as const;

/** Rows of squares that are joined to each other, from the upper left. */
export const squares = (columns: number, rows: number): string =>
  designText(
    [SQUARE],
    place(SQUARE, 0, 0),
    ...Array.from({ length: columns * rows - 1 }, (_, i): Command => {
      const isFirst = (i + 1) % columns === 0;
      // Every command before made a tile and a group.
      const onto = tileId(`made${2 * (isFirst ? i + 1 - columns : i)}`);
      return {
        kind: 'joinEdges',
        fixed: { tile: onto, edge: edgeIndex(isFirst ? BOTTOM : RIGHT, 4) },
        moving: { def: SQUARE.id, edge: edgeIndex(isFirst ? TOP : LEFT, 4) },
      };
    }),
  );
