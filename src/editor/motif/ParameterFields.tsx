import { assertNever, degrees } from '../../core/brand.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { DrawnDef, Motif, TileDef } from '../../core/model/tile.ts';
import { generateStrands } from '../../core/pattern/generate.ts';
import { MOTIF_PARAMETERS } from '../../core/pattern/parameters.ts';
import { FIELDS } from '../ui/field.ts';
import { SliderField } from '../ui/slider-field.tsx';

interface ParameterFieldsProps {
  readonly def: TileDef;
  readonly motif: Exclude<Motif, { readonly kind: 'none' | 'infer' | 'custom' }>;
  readonly onChange: (motif: Motif, setting: string) => void;
}

/** The two numbers that decide how a motif looks. */
export function ParameterFields({ def, motif, onChange }: ParameterFieldsProps) {
  const sides = shapeEdges(def.shape).length;
  const angle = (
    <SliderField
      label="Angle"
      unit="°"
      value={motif.angle}
      range={MOTIF_PARAMETERS[motif.kind](sides).angle}
      onChange={(value) => onChange({ ...motif, angle: degrees(value) }, 'angle')}
      help="Between the strands and the edge that they start from"
    />
  );
  switch (motif.kind) {
    case 'star':
    case 'rosette':
    case 'extendedRosette': {
      const drawn = drawnDepth({ ...def, motif }, sides);
      return (
        <div className={FIELDS}>
          {angle}
          <SliderField
            label="Depth"
            value={motif.depth}
            range={MOTIF_PARAMETERS[motif.kind](sides).depth}
            onChange={(depth) => onChange({ ...motif, depth }, 'depth')}
            help="How many edges further each strand ends"
            note={
              drawn !== null && drawn < motif.depth
                ? `At this angle, the strands span ${drawn} at most`
                : undefined
            }
          />
        </div>
      );
    }
    case 'hankin':
      return (
        <div className={FIELDS}>
          {angle}
          <SliderField
            label="Offset"
            value={motif.offset}
            range={MOTIF_PARAMETERS.hankin().offset}
            onChange={(offset) => onChange({ ...motif, offset }, 'offset')}
            help="How far from the middle of an edge its two strands start"
          />
        </div>
      );
    default:
      return assertNever(motif);
  }
}

/** The angle limits the depth. null if there are no strands. */
function drawnDepth(def: DrawnDef, sides: number): number | null {
  const [strand] = generateStrands(def);
  if (!strand || strand.start.edge === null || strand.end.edge === null) return null;
  return (strand.end.edge - strand.start.edge + sides) % sides;
}
