import { assertNever, degrees } from '../brand.ts';
import { isRegular, shapeEdges } from '../model/shape.ts';
import type { Motif, TileShape } from '../model/tile.ts';
import { firstTemplate } from './customTemplate.ts';

/** What a slider offers. `initial` can lie between steps or outside the range: see snapToRange. */
export interface ParameterRange {
  readonly initial: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Ranges for a tile with this many sides. Angles are in degrees, depths in edges, offsets in edge lengths. */
export const MOTIF_PARAMETERS = {
  star: (sides: number) => ({
    angle: { initial: 90 - 180 / (2 * sides), min: 180 / sides, max: 90, step: 0.1 },
    depth: { initial: sides > 4 ? 2 : 1, min: 1, max: Math.floor((sides - 1) / 2), step: 1 },
  }),
  rosette: (sides: number) => ({
    angle: { initial: 180 / sides, min: 0, max: 90 - (45 * (sides - 2)) / sides, step: 0.01 },
    depth: { initial: sides === 6 ? 2 : 3, min: 1, max: Math.floor(sides / 2), step: 1 },
  }),
  extendedRosette: (sides: number) => ({
    angle: {
      initial: 360 / sides,
      min: 180 / sides,
      max: 180 * (1 / 2 + (6 - sides) / (4 * sides)),
      step: 0.01,
    },
    depth: { initial: 3, min: 2, max: Math.floor(sides / 2) + 1, step: 1 },
  }),
  hankin: () => ({
    angle: { initial: 45, min: 0, max: 90, step: 0.1 },
    offset: { initial: 0, min: -0.5, max: 0.5, step: 0.01 },
  }),
} satisfies Partial<Record<Motif['kind'], (sides: number) => Readonly<Record<string, ParameterRange>>>>;

/** The sliders for one template of a Custom motif. */
export const TEMPLATE_PARAMETERS = {
  startOffset: { initial: 0, min: -0.5, max: 0.5, step: 0.01 },
  endOffset: { initial: 0, min: -0.5, max: 0.5, step: 0.01 },
  controlPoints: { initial: 1, min: 0, max: 6, step: 1 },
} satisfies Readonly<Record<string, ParameterRange>>;

/**
 * The value a slider takes when it is set to `value`: rounded to as many decimals as the step has, then kept
 * within the range. So the ends of the range can be chosen exactly, even if they lie between steps.
 */
export function snapToRange({ min, max, step }: ParameterRange, value: number): number {
  if (Number.isNaN(value)) return min;
  const decimals = String(step).split('.')[1]?.length ?? 0;
  return Math.max(min, Math.min(max, Number(value.toFixed(decimals))));
}

/** The motifs that make sense for a tile, in the order in which they are listed. */
export function offeredMotifs(
  shape: TileShape,
  { infer }: { readonly infer: boolean },
): readonly Exclude<Motif['kind'], 'none'>[] {
  return [
    ...(isRegular(shape) ? (['star', 'rosette', 'extendedRosette'] as const) : []),
    'hankin',
    ...(infer ? (['infer'] as const) : []),
    'custom',
  ];
}

/** What the pattern editor shows for a tile that has no motif yet. */
export const openingMotif = (shape: TileShape): 'star' | 'hankin' => (isRegular(shape) ? 'star' : 'hankin');

/** A motif with the settings it has when it is chosen from the list. */
export function defaultMotif(kind: Motif['kind'], shape: TileShape): Motif {
  const sides = shapeEdges(shape).length;
  const initial = (range: ParameterRange) => snapToRange(range, range.initial);
  switch (kind) {
    case 'star':
    case 'rosette':
    case 'extendedRosette': {
      const { angle, depth } = MOTIF_PARAMETERS[kind](sides);
      return { kind, angle: degrees(initial(angle)), depth: initial(depth) };
    }
    case 'hankin': {
      const { angle, offset } = MOTIF_PARAMETERS.hankin();
      return { kind, angle: degrees(initial(angle)), offset: initial(offset) };
    }
    case 'custom':
      return { kind, templates: [firstTemplate(shape)] };
    case 'infer':
    case 'none':
      return { kind };
    default:
      return assertNever(kind);
  }
}
