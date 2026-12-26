import { compose, type Point } from '../../../core/geometry/space.ts';
import type { Line } from '../../../core/geometry/vector.ts';
import type { DesignIndex } from '../../../core/model/designIndex.ts';
import { isDrawn } from '../../../core/model/tile.ts';
import type { FreeVariable, SegmentRef } from '../../../core/optimize/constraint.ts';
import { pointsOn, wishesIn } from '../../../core/optimize/relation.ts';
import { linesInWork, placeOf, type Spot, spotsOf } from '../../adjusting/spots.ts';
import { matrix, segmentsPath } from '../../drawing/paths.ts';
import { linePickOf } from '../../store/editorState.ts';
import { useEditor } from '../../store/editorStore.ts';
import { useHighlight } from '../highlights.ts';
import { sceneOf } from '../scene.ts';
import { Badges } from './Badges.tsx';
import { movedPath } from './movedPath.ts';
import { OldLines } from './OldLines.tsx';

const LINE = '[stroke-linecap:round]';
const PICKED = `${LINE} stroke-accent stroke-[calc(var(--strand-width)+var(--screen-px)*3.5)]`;
const HOVERED = `${LINE} stroke-ink-muted stroke-[calc(var(--strand-width)+var(--screen-px)*3)]`;
/** What else would move. */
const MOVED = `${LINE} stroke-ink-muted/45 stroke-[calc(var(--strand-width)+var(--screen-px)*2)]`;

/** On top of the tiles: the lines that someone works on, their points, and what a click would be about. */
export function AdjustMarks() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const pick = useEditor(linePickOf);
  const highlight = useHighlight((now) => now);
  const { index } = sceneOf(design);
  const pointedAt = highlight?.kind === 'relation' ? highlight.id : null;
  const shown = pointedAt === null ? pick : { picked: [], open: pointedAt };
  const lines = linesInWork(index, adjusting, shown);
  const isList = shown.picked.length === 0 && shown.open === null;
  // While someone picks lines or looks at one relation, the others would only be in the way.
  const listed = wishesIn(design, adjusting.relations).filter(
    ({ relation }) => isList || relation.id === shown.open,
  );
  const inBlue = isList ? listed.flatMap(({ wish }) => wish.segments) : lines;
  const spots = spotsOf(design, adjusting, shown);
  const spot = highlight?.kind === 'spot' ? spots[highlight.spot] : undefined;
  const line = highlight?.kind === 'line' ? highlight.line : null;
  const isThere = line !== null && index.hasTile(line.strand.tile);
  const moving = spot?.point ? [spot.point.variable] : isThere ? pointsOn(design, line) : [];
  return (
    <g className="fill-none">
      {isList && <OldLines />}
      <MovedLines index={index} points={moving} />
      <Lines index={index} lines={inBlue} look={PICKED} />
      {isThere && <Lines index={index} lines={[line]} look={HOVERED} />}
      {spots.map((each, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they have no name but their place on the lines
        <SpotMark key={i} spot={each} along={lines[each.line]} isHovered={each === spot} index={index} />
      ))}
      <Badges
        lines={listed.flatMap(({ relation, wish }) => {
          const number = adjusting.relations.indexOf(relation) + 1;
          return wish.segments.map((segment) => ({ number, line: placeOf(index, segment) }));
        })}
      />
    </g>
  );
}

interface LinesProps {
  readonly index: DesignIndex;
  readonly lines: readonly SegmentRef[];
  readonly look: string;
}

const Lines = ({ index, lines, look }: LinesProps) => (
  <path d={segmentsPath(lines.map((line) => placeOf(index, line)))} className={look} />
);

interface MovedLinesProps {
  readonly index: DesignIndex;
  readonly points: readonly FreeVariable[];
}

/** A motif belongs to all copies of a tile, so what moves in one of them moves in all. */
function MovedLines({ index, points }: MovedLinesProps) {
  const [point] = points;
  if (!point || !index.hasDef(point.def)) return null;
  const def = index.def(point.def);
  if (!isDrawn(def)) return null;
  const path = movedPath(def, points);
  const copies = sceneOf(index.design).tiles.filter(({ placed }) => placed.def.id === def.id);
  return (
    <g className={MOVED}>
      <defs>
        <path id="moved-lines" d={path} />
      </defs>
      {copies.map(({ placed, toCanvas }) => (
        <use key={placed.id} href="#moved-lines" transform={matrix(toCanvas)} />
      ))}
    </g>
  );
}

interface SpotMarkProps {
  readonly spot: Spot;
  readonly along: SegmentRef | undefined;
  readonly isHovered: boolean;
  readonly index: DesignIndex;
}

/** A filled point may move, and a hollow one stays. A bar is only an end. */
function SpotMark({ spot: { at, point }, along, isHovered, index }: SpotMarkProps) {
  if (!point) return along ? <EndBar at={at} line={placeOf(index, along)} isHovered={isHovered} /> : null;
  const look = point.mayMove ? 'fill-accent stroke-canvas' : 'fill-canvas stroke-accent';
  const size = isHovered ? '[r:calc(var(--screen-px)*8.5)]' : '[r:calc(var(--screen-px)*6)]';
  return (
    <circle
      data-point={point.mayMove ? 'moves' : 'stays'}
      cx={at.x}
      cy={at.y}
      className={`stroke-[calc(var(--screen-px)*2)] transition-[r] ${look} ${size}`}
    />
  );
}

interface EndBarProps {
  readonly at: Point<'canvas'>;
  readonly line: Line<'canvas'>;
  readonly isHovered: boolean;
}

function EndBar({ at, line: [from, to], isHovered }: EndBarProps) {
  const turn = Math.atan2(to.y - from.y, to.x - from.x);
  const place = compose(
    { a: 1, b: 0, c: 0, d: 1, e: at.x, f: at.y },
    { a: Math.cos(turn), b: Math.sin(turn), c: -Math.sin(turn), d: Math.cos(turn), e: 0, f: 0 },
  );
  return (
    <g data-end transform={matrix(place)}>
      <rect
        className={`fill-accent stroke-canvas stroke-[calc(var(--screen-px)*1)] ${
          isHovered
            ? '[height:calc(var(--screen-px)*20)] [width:calc(var(--screen-px)*5)] [x:calc(var(--screen-px)*-2.5)] [y:calc(var(--screen-px)*-10)]'
            : '[height:calc(var(--screen-px)*14)] [width:calc(var(--screen-px)*3)] [x:calc(var(--screen-px)*-1.5)] [y:calc(var(--screen-px)*-7)]'
        }`}
      />
    </g>
  );
}
