import type { StripSettings } from '../../../core/model/design.ts';
import {
  type StripOnSheet,
  slitsAtEnds,
  slitsThrough,
  stripsOffSheet,
} from '../../../core/trace/cutTemplate.ts';
import type { CutLine } from '../../../core/trace/strip.ts';
import { cutPaths } from '../../../core/trace/templateSvg.ts';
import { polygonPath, segmentsPath } from '../../drawing/paths.ts';

interface SheetDrawingProps {
  readonly strips: readonly StripOnSheet[];
  readonly settings: StripSettings;
}

/**
 * The paper and the lines of the file, in px of the sheet. What the problems are about has a red glow, which can also be seen
 * when the strips are tiny. Paper is white in dark mode too.
 */
export function SheetDrawing({ strips, settings }: SheetDrawingProps) {
  const { printWidth, printHeight } = settings;
  const { tooLong, tooLow } = stripsOffSheet(strips, settings);
  const isOff = new Set([...tooLong, ...tooLow]);
  return (
    <g className="scheme-light">
      <rect
        width={printWidth}
        height={printHeight}
        className="fill-canvas stroke-field-line [stroke-width:var(--screen-px)]"
      />
      <path
        data-mark="off"
        d={strips
          .filter((_, i) => isOff.has(i))
          .map(outlineOf)
          .join('')}
        className="fill-danger stroke-danger opacity-25 [stroke-width:calc(var(--screen-px)*6)]"
      />
      <MarkedSlits name="open" slits={strips.flatMap(slitsAtEnds)} />
      <MarkedSlits name="through" slits={strips.flatMap((strip) => slitsThrough(strip))} />
      {/* What is cut last is at the bottom, because otherwise nothing but outlines could be seen from far away. */}
      {cutPaths(strips)
        .toReversed()
        .map(({ kind, color, paths }) => (
          <path
            key={kind}
            data-cut={kind}
            d={paths.join('')}
            stroke={color}
            className="[stroke-width:var(--strand-width)]"
          />
        ))}
    </g>
  );
}

const MarkedSlits = ({ name, slits }: { readonly name: string; readonly slits: readonly CutLine[] }) => (
  <path
    data-mark={name}
    d={segmentsPath(slits.map(({ from, to }) => [from, to]))}
    className="stroke-danger opacity-25 [stroke-linecap:round] [stroke-width:calc(var(--screen-px)*8)]"
  />
);

const outlineOf = ({ left, right, top, bottom }: StripOnSheet): string =>
  polygonPath([
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]);
