import { assertNever, defined, degrees } from '../brand.ts';
import { apply, invert } from '../geometry/space.ts';
import type { Motif, TileDef } from '../model/tile.ts';
import { templateFrame } from '../pattern/customTemplate.ts';
import type { FreeVariable } from './constraint.ts';

// The search works in px of the tile's own frame, although control points are stored relative to an edge.
// Its step size and its first directions are part of the behaviour, and both are in these units.

/** How many numbers a variable takes in the search vector: an angle, or x and y. */
export const sizeOf = ({ kind }: FreeVariable): number => (kind === 'motifAngle' ? 1 : 2);

/** An angle in degrees, or a control point in px. null when the motif has no such variable. */
export function readVariable({ shape, motif }: TileDef, variable: FreeVariable): readonly number[] | null {
  switch (variable.kind) {
    case 'motifAngle':
      return 'angle' in motif ? [motif.angle] : null;
    case 'controlPoint': {
      const template = motif.kind === 'custom' ? motif.templates[variable.template] : undefined;
      const point = template?.controlPoints[variable.point];
      if (!template || !point) return null;
      const { x, y } = apply(templateFrame(shape, template), point);
      return [x, y];
    }
    default:
      return assertNever(variable);
  }
}

/** The definition with one variable set. It must have that variable. */
export function writeVariable(def: TileDef, variable: FreeVariable, values: readonly number[]): TileDef {
  return { ...def, motif: changedMotif(def, variable, values) };
}

function changedMotif({ shape, motif }: TileDef, variable: FreeVariable, values: readonly number[]): Motif {
  const x = defined(values[0], 'variable');
  switch (variable.kind) {
    case 'motifAngle':
      if (!('angle' in motif)) throw new Error('This motif has no angle');
      return { ...motif, angle: degrees(x) };
    case 'controlPoint': {
      if (motif.kind !== 'custom') throw new Error('This motif has no control points');
      const y = defined(values[1], 'variable');
      return {
        ...motif,
        templates: motif.templates.map((template, i) => {
          if (i !== variable.template) return template;
          const moved = apply(invert(templateFrame(shape, template)), { x, y });
          return { ...template, controlPoints: template.controlPoints.with(variable.point, moved) };
        }),
      };
    }
    default:
      return assertNever(variable);
  }
}
