import { defined } from '../../../core/brand.ts';
import { distanceToSegment } from '../../../core/geometry/segment.ts';
import { apply, invert } from '../../../core/geometry/space.ts';
import { distance } from '../../../core/geometry/vector.ts';
import { isDrawn } from '../../../core/model/tile.ts';
import type { SegmentRef } from '../../../core/optimize/constraint.ts';
import { withEndAt } from '../../../core/optimize/lines.ts';
import { choosePoint } from '../../adjusting/list.ts';
import { pickLine, setPickedEnd } from '../../adjusting/pick.ts';
import { linesInWork, placeOf, type Spot, spotsOf } from '../../adjusting/spots.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { linePickOf } from '../../store/editorState.ts';
import { NO_LINES } from '../../store/mode.ts';
import { INFERRED_LINE } from '../../text/relations.ts';
import { lineUnder } from '../adjust/lineUnder.ts';
import { highlight } from '../highlights.ts';
import type { Precision } from '../precision.ts';
import { sceneOf } from '../scene.ts';
import type { CanvasPointer, CanvasTool, Drag } from '../tool.ts';

/** px on the screen. */
const REACH: Readonly<Record<Precision, { readonly spot: number; readonly line: number }>> = {
  fine: { spot: 10, line: 8 },
  coarse: { spot: 20, line: 16 },
};

/** Only enough to decide between two that are equally far away. */
const A_BIT = 1000;

/** What is under the pointer. Points come first, because they lie on lines. */
type Look =
  | { readonly kind: 'spot'; readonly number: number; readonly spot: Spot }
  | { readonly kind: 'line'; readonly line: SegmentRef }
  | { readonly kind: 'inferred' }
  | { readonly kind: 'nothing' };

/** Picks lines, says which points may move, and lets a picked line end at another crossing. Every other drag pans. */
export function adjustTool(store: EditorStore): CanvasTool {
  function look({ at, precision, screenPx }: CanvasPointer): Look {
    const { design, adjusting, ...state } = store.getState();
    const { spot: toSpot, line: toLine } = REACH[precision];
    const pick = linePickOf(state);
    const spots = spotsOf(design, adjusting, pick);
    const { index } = sceneOf(design);
    const lines = linesInWork(index, adjusting, pick).map((line) => placeOf(index, line));
    // Two lines can end in the same place. Then the one counts that the pointer is on.
    const far = spots.map(
      (spot) => distance(spot.at, at) + distanceToSegment(at, defined(lines[spot.line], 'line')) / A_BIT,
    );
    const nearest = Math.min(...far);
    if (nearest < toSpot * screenPx) {
      const number = far.indexOf(nearest);
      return { kind: 'spot', number, spot: defined(spots[number], 'spot') };
    }
    const line = lineUnder(sceneOf(design), at, toLine * screenPx);
    if (line === 'inferred') return { kind: 'inferred' };
    return line ? { kind: 'line', line } : { kind: 'nothing' };
  }

  return {
    hover: (pointer) => {
      const under: Look = pointer ? look(pointer) : { kind: 'nothing' };
      switch (under.kind) {
        case 'spot':
          highlight({ kind: 'spot', spot: under.number });
          return under.spot.point ? 'pointer' : 'move';
        case 'line':
          highlight({ kind: 'line', line: under.line });
          return 'pointer';
        default:
          highlight(null);
          return 'pan';
      }
    },
    press: (from) => {
      const under = look(from);
      switch (under.kind) {
        case 'spot': {
          const { spot } = under;
          const { point, end } = spot;
          return {
            ...(point ? { click: () => choosePoint(store, point.variable, !point.mayMove) } : {}),
            ...(end ? { drag: () => dragEnd(store, spot) } : {}),
          };
        }
        case 'line':
          return { click: () => pickLine(store, under.line) };
        case 'inferred':
          return { click: () => store.getState().refuse(INFERRED_LINE) };
        default:
          return { click: () => store.getState().pickLines(NO_LINES) };
      }
    },
  };
}

/** The end jumps to the crossing that is nearest to the pointer. */
function dragEnd(store: EditorStore, { line, end }: Spot): Drag {
  const { design, adjusting, pickLines, ...state } = store.getState();
  const before = linePickOf(state);
  const { index } = sceneOf(design);
  const segment = linesInWork(index, adjusting, before)[line];
  // Undo can take the line away, or change what there is to jump to.
  const isOver = () => store.getState().design !== design;
  const move = ({ at }: CanvasPointer) => {
    if (!segment || !end || isOver()) return;
    const { tile, strand } = segment.strand;
    const placed = index.tile(tile);
    if (!isDrawn(placed.def)) return;
    const point = apply(invert(index.toCanvas(placed)), at);
    const part = withEndAt(placed.def, { strand, from: segment.from, to: segment.to }, end, point);
    setPickedEnd(store, line, end, part[end]);
  };
  return { move, drop: move, cancel: () => !isOver() && pickLines(before) };
}
