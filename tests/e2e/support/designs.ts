import { degrees, tileDefId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { execute } from '../../../src/core/commands/execute.ts';
import { saveDesign } from '../../../src/core/file/saveDesign.ts';
import { compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';

const regular = (sides: number): TileDef => ({
  id: tileDefId(`${sides} sides`),
  shape: { kind: 'regular', sides },
  motif: { kind: 'hankin', angle: degrees(60), offset: 0 },
});
/** Its sides are 50 px long at 1:1, like those of all regular tiles. */
export const SQUARE = regular(4);
export const TRIANGLE = regular(3);
export const DECAGON = regular(10);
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
export const designText = (...made: Parameters<typeof design>): string => saveDesign(design(...made));
