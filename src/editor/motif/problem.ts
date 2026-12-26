import { assertNever, degrees } from '../../core/brand.ts';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import { isDrawn, type Motif, type TileDef } from '../../core/model/tile.ts';
import { generateStrands } from '../../core/pattern/generate.ts';
import { strandsInside } from '../../core/pattern/inside.ts';
import { MOTIF_PARAMETERS } from '../../core/pattern/parameters.ts';
import type { Strand } from '../../core/pattern/strand.ts';

/** Why a motif can't be drawn as it should be. */
export type MotifProblem =
  /** A strand leaves the tile. Such a motif can't be applied, because its strips would lie on other tiles. */
  | { readonly kind: 'leavesTile'; readonly motif: 'custom'; readonly templates: readonly number[] }
  | {
      readonly kind: 'leavesTile' | 'empty';
      readonly motif: AngledKind;
      readonly nearestAngle: number | null;
    };

type AngledMotif = Extract<Motif, { readonly angle: number }>;
type AngledKind = AngledMotif['kind'];

export const leavesTile = (def: TileDef, strand: Strand): boolean => !strandsInside(def.shape, [strand]);

/** null if all is well. A tile that is meant to be empty is no problem. */
export function problemOf(def: TileDef): MotifProblem | null {
  if (!isDrawn(def)) return null;
  const { motif } = def;
  switch (motif.kind) {
    case 'none':
      return null;
    case 'custom': {
      const outside = generateStrands(def).filter((strand) => leavesTile(def, strand));
      const templates = [...new Set(outside.flatMap(({ template }) => template ?? []))];
      return templates.length > 0 ? { kind: 'leavesTile', motif: 'custom', templates } : null;
    }
    case 'star':
    case 'rosette':
    case 'extendedRosette':
    case 'hankin': {
      const strands = generateStrands(def);
      if (strands.length > 0 && strandsInside(def.shape, strands)) return null;
      const kind = strands.length > 0 ? 'leavesTile' : 'empty';
      return { kind, motif: motif.kind, nearestAngle: nearestAngle(def, motif) };
    }
    default:
      return assertNever(motif);
  }
}

/** Degrees between the angles that are tried. */
const ANGLE_STEP = 0.5;

/** The nearest angle at which the motif can be drawn with its other setting as it is. */
function nearestAngle(def: TileDef, motif: AngledMotif): number | null {
  const range: ParameterRange = MOTIF_PARAMETERS[motif.kind](shapeEdges(def.shape).length).angle;
  const works = (angle: number) => {
    const strands = generateStrands({ ...def, motif: { ...motif, angle: degrees(angle) } });
    return strands.length > 0 && strandsInside(def.shape, strands);
  };
  const steps = Math.ceil((range.max - range.min) / ANGLE_STEP);
  const from = Math.round(motif.angle / ANGLE_STEP) * ANGLE_STEP;
  for (let step = 0; step <= steps; step++) {
    for (const angle of [from + step * ANGLE_STEP, from - step * ANGLE_STEP]) {
      const possible = snapToRange(range, angle);
      if (possible !== motif.angle && works(possible)) return possible;
    }
  }
  return null;
}
