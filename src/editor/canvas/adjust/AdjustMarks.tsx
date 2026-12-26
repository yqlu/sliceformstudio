import { defined } from '../../../core/brand.ts';
import { apply } from '../../../core/geometry/space.ts';
import type { StrandRef } from '../../../core/model/design.ts';
import type { DesignIndex } from '../../../core/model/designIndex.ts';
import { shapeVertices } from '../../../core/model/shape.ts';
import { isDrawn } from '../../../core/model/tile.ts';
import type { FreeVariable, SegmentRef } from '../../../core/optimize/constraint.ts';
import { lineIn, pointsOn, wishesIn } from '../../../core/optimize/relation.ts';
import { isBroken, runOfList } from '../../adjusting/outcome.ts';
import { isLineIn, linesInWork, placeOf, spotsOf } from '../../adjusting/spots.ts';
import { matrix, polygonPath, segmentsPath } from '../../drawing/paths.ts';
import { linePickOf } from '../../store/editorState.ts';
import { useEditor } from '../../store/editorStore.ts';
import type { LinePick } from '../../store/mode.ts';
import { useHighlight } from '../highlights.ts';
import { useKeyboardOnCanvas } from '../keyboardFocus.ts';
import { sceneOf } from '../scene.ts';
import { Badges } from './Badges.tsx';
import { tilesOf } from './brokenTiles.ts';
import { InCrops } from './InCrops.tsx';
import { movedPath } from './movedPath.ts';
import { OldLines } from './OldLines.tsx';
import { SpotMark } from './SpotMark.tsx';

const LINE = '[stroke-linecap:round]';
const PICKED = `${LINE} stroke-accent stroke-[calc(var(--strand-width)+var(--screen-px)*3.5)]`;
const HOVERED = `${LINE} stroke-ink-muted stroke-[calc(var(--strand-width)+var(--screen-px)*3)]`;
/** The one that the keyboard went to, with a line around it that sets it off from all others. */
const AT_KEYS = `${LINE} stroke-ink stroke-[calc(var(--strand-width)+var(--screen-px)*3)]`;
const AROUND_KEYS = `${LINE} stroke-accent/35 stroke-[calc(var(--strand-width)+var(--screen-px)*14)]`;
/** What else would move. */
const MOVED = `${LINE} stroke-ink-muted/45 stroke-[calc(var(--strand-width)+var(--screen-px)*2)]`;

/** On top of the tiles: the lines that someone works on, their points, and what a click would be about. */
export function AdjustMarks() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const pick = useEditor(linePickOf);
  const highlight = useHighlight((now) => now);
  const { index } = sceneOf(design);
  const isOnCanvas = useKeyboardOnCanvas();
  const pointedAt = highlight?.kind === 'relation' ? highlight.id : null;
  const shown: LinePick = pointedAt === null ? pick : { picked: [], open: pointedAt, at: null };
  const at = isOnCanvas ? shown.at : null;
  const lines = linesInWork(index, adjusting, shown);
  const isList = shown.picked.length === 0 && shown.open === null;
  // While someone picks lines or looks at one relation, the others would only be in the way.
  const listed = wishesIn(design, adjusting.relations).filter(
    ({ relation }) => isList || relation.id === shown.open,
  );
  const inBlue = isList ? listed.flatMap(({ wish }) => wish.segments) : lines;
  const spots = spotsOf(design, adjusting, shown);
  const spot = highlight?.kind === 'spot' ? spots[highlight.spot] : undefined;
  const spotOfKeys = at?.kind === 'spot' ? spots[at.spot] : undefined;
  // Undo can take away what the mouse is on.
  const line = highlight?.kind === 'line' && isLineIn(index, highlight.line) ? highlight.line : null;
  const lineOfKeys = at?.kind === 'line' ? lineIn(index, at.line) : null;
  const pointed = (spot ?? spotOfKeys)?.point;
  const toMove = line ?? lineOfKeys;
  const moving = pointed ? [pointed.variable] : toMove ? pointsOn(design, toMove) : [];
  return (
    <g className="fill-none">
      {pick.picked.length === 0 && <OldLines />}
      {pick.picked.length === 0 && <BrokenMarks />}
      <MovedLines index={index} points={moving} />
      <Lines index={index} lines={inBlue} look={PICKED} />
      {line && !isPicked(line, lines) && <Lines index={index} lines={[line]} look={HOVERED} />}
      {lineOfKeys && (
        <>
          <Lines index={index} lines={[lineOfKeys]} look={AROUND_KEYS} />
          <Lines index={index} lines={[lineOfKeys]} look={isPicked(lineOfKeys, lines) ? PICKED : AT_KEYS} />
        </>
      )}
      {spots.map((each) => (
        <SpotMark
          key={`${each.line} ${each.at.x} ${each.at.y}`}
          spot={each}
          line={placeOf(index, defined(lines[each.line], 'line'))}
          isPointedAt={each === spot || each === spotOfKeys}
        />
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

/** Whether one of these is on a line, or on a part of it. */
const isPicked = ({ strand, from, to }: SegmentRef, lines: readonly SegmentRef[]): boolean =>
  lines.some((other) => sameStrand(other.strand, strand) && from <= other.from && other.to <= to);
const sameStrand = (a: StrandRef, b: StrandRef): boolean => a.tile === b.tile && a.strand === b.strand;

/** Tiles that the last run has broken. */
function BrokenMarks() {
  const design = useEditor((state) => state.design);
  const run = useEditor((state) => runOfList(state.design, state.adjusting));
  if (!run || !isBroken(run.result.broken)) return null;
  return (
    <path
      data-broken
      d={tilesOf(design, run.result.broken)
        .map(({ placed, toCanvas }) =>
          polygonPath(shapeVertices(placed.def.shape).map((corner) => apply(toCanvas, corner))),
        )
        .join('')}
      className="stroke-[calc(var(--edge-width)+var(--screen-px)*2)] stroke-conflict"
    />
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
      <InCrops tiles={copies} name="moved-in">
        {({ toCanvas }) => <use href="#moved-lines" transform={matrix(toCanvas)} />}
      </InCrops>
    </g>
  );
}
