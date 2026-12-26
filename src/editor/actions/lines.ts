import type { Point } from '../../core/geometry/space.ts';
import { dot, midpoint, norm, subtract } from '../../core/geometry/vector.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { isDrawn } from '../../core/model/tile.ts';
import type { SegmentRef } from '../../core/optimize/constraint.ts';
import { endsOf, linesOf, placesFor } from '../../core/optimize/lines.ts';
import { lineIn, pickedIn } from '../../core/optimize/relation.ts';
import { isSeen } from '../adjusting/inCrop.ts';
import { choosePoint } from '../adjusting/list.ts';
import { pickLine, setPickedEnd } from '../adjusting/pick.ts';
import { linesInWork, placeOf, type Spot, spotsOf } from '../adjusting/spots.ts';
import { type SceneTile, sceneOf } from '../canvas/scene.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, linePickOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { NO_LINES, type PlaceOfKeys } from '../store/mode.ts';
import { tileNameIn } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nextPlace, type Step } from './nextPlace.ts';

// Adjusting lines with the keyboard: go to a line and press Enter, twice, and choose in the list beside the canvas.

type State = Pick<EditorState, 'design' | 'adjusting' | 'mode'>;

const onCanvas = (action: Pick<Action, 'label' | 'keys' | 'isEnabled' | 'run'>): Action => ({
  ...action,
  modes: ['adjust'],
  onlyOnCanvas: true,
});

const lineAt = (state: State): SegmentRef | null => {
  const { at } = linePickOf(state);
  return at?.kind === 'line' ? lineIn(indexDesign(state.design), at.line) : null;
};
function spotAt(state: State): Spot | null {
  const pick = linePickOf(state);
  return pick.at?.kind === 'spot'
    ? (spotsOf(state.design, state.adjusting, pick)[pick.at.spot] ?? null)
    : null;
}

/** Of these tiles, and only those that can be seen. */
const linesOn = (index: DesignIndex, tiles: readonly SceneTile[]): readonly SegmentRef[] =>
  tiles
    .flatMap(({ placed: { id, def } }) =>
      isDrawn(def)
        ? linesOf(def).map(({ strand, from, to }) => ({ strand: { tile: id, strand }, from, to }))
        : [],
    )
    .filter((line) => isSeen(index, line));

function goTo(line: SegmentRef): void {
  const { design, pickLines } = editorStore.getState();
  const index = indexDesign(design);
  const picked = pickedIn(index, line);
  if (!picked) return;
  pickLines({ at: { kind: 'line', line: picked } });
  const [from, to] = placeOf(index, line);
  const box = boxAround([from, to]);
  if (box) currentViewport()?.reveal(box);
  const name = tileNameIn(design, index.tile(line.strand.tile).def).toLowerCase();
  announce(`Line of the ${name}, ${Math.round(norm(subtract(to, from)))} px long`);
}

const middleOf = (state: State, line: SegmentRef): Point<'canvas'> =>
  midpoint(placeOf(indexDesign(state.design), line));

const goToLine = (label: string, keys: string, step: Step): Action =>
  onCanvas({
    label,
    keys: [keys],
    run: () => {
      const state = editorStore.getState();
      const { index, tiles } = sceneOf(state.design);
      const lines = linesOn(index, tiles);
      const now = lineAt(state);
      if (now) {
        const isHere = ({ strand, from }: SegmentRef) =>
          strand.tile === now.strand.tile && strand.strand === now.strand.strand && from === now.from;
        const next = lines[nextPlace(lines, isHere, step)];
        if (next) goTo(next);
        return;
      }
      const middle = currentViewport()?.middle ?? { x: 0, y: 0 };
      const far = lines.map((line) => norm(subtract(middleOf(state, line), middle)));
      const nearest = lines[far.indexOf(Math.min(...far))];
      if (nearest) goTo(nearest);
    },
  });

const ARROWS = {
  arrowleft: { x: -1, y: 0 },
  arrowright: { x: 1, y: 0 },
  arrowup: { x: 0, y: -1 },
  arrowdown: { x: 0, y: 1 },
} as const;

/** To the line that is nearest in a direction, or an end of a picked line to its next crossing there. */
const goFurther = (key: keyof typeof ARROWS, direction: string): Action =>
  onCanvas({
    label: `Go to the line ${direction}`,
    keys: [key],
    isEnabled: (state) => lineAt(state) !== null || Boolean(spotAt(state)?.end),
    run: () => {
      const state = editorStore.getState();
      const spot = spotAt(state);
      if (spot) moveEnd(state, spot, ARROWS[key]);
      else nextInDirection(state, ARROWS[key]);
    },
  });

function nextInDirection(state: State, towards: Point<'canvas'>): void {
  const now = lineAt(state);
  if (!now) return;
  const from = middleOf(state, now);
  const { index, tiles } = sceneOf(state.design);
  const near = tiles.filter(({ middle, radius }) => norm(subtract(middle, from)) < radius + NEAR);
  let best: { readonly line: SegmentRef; readonly far: number } | null = null;
  for (const line of linesOn(index, near)) {
    const way = subtract(midpoint(placeOf(index, line)), from);
    const along = dot(way, towards);
    const beside = Math.abs(way.x * towards.y - way.y * towards.x);
    // Straight ahead counts more than near.
    if (along < 1 || beside > along) continue;
    const far = along + 2 * beside;
    if (far < (best?.far ?? Number.POSITIVE_INFINITY)) best = { line, far };
  }
  if (best) goTo(best.line);
}
/** px on the canvas. Further away, there is always a nearer line. */
const NEAR = 150;

function moveEnd(state: State, { line, end }: Spot, towards: Point<'canvas'>): void {
  if (!end) return;
  const index = indexDesign(state.design);
  const segment = linesInWork(index, state.adjusting, linePickOf(state))[line];
  const def = segment && index.tile(segment.strand.tile).def;
  if (!segment || !def || !isDrawn(def)) return;
  const [from, to] = placeOf(index, segment);
  const isForwards = dot(subtract(to, from), towards) > 0;
  const stop = segment[end] + (isForwards ? 1 : -1);
  const part = { strand: segment.strand.strand, from: segment.from, to: segment.to };
  const place = placesFor(def, part, end).find((other) => other.line[end] === stop);
  if (!place) return;
  setPickedEnd(editorStore, line, end, stop);
  const [a, b] = endsOf(def, place.line);
  announce(`This line is ${Math.round(norm(subtract(a, b)))} px long now`);
}

const goToSpot = (label: string, keys: string, step: Step): Action =>
  onCanvas({
    label,
    keys: [keys],
    isEnabled: (state) => spotsOf(state.design, state.adjusting, linePickOf(state)).length > 0,
    run: () => {
      const state = editorStore.getState();
      const { at } = linePickOf(state);
      const spots = spotsOf(state.design, state.adjusting, linePickOf(state));
      const now = at?.kind === 'spot' ? at.spot : -1;
      const next = nextPlace([...spots.keys()], (place) => place === now, step);
      const spot = spots[next];
      if (!spot) return;
      state.pickLines({ at: { kind: 'spot', spot: next } });
      const box = boxAround([spot.at]);
      if (box) currentViewport()?.reveal(box);
      announce(`${whatItIs(spot)}, ${next + 1} of ${spots.length}`);
    },
  });

function whatItIs({ point, end }: Spot): string {
  if (!point) return 'End of the line';
  return `Point${end ? ' at the end of the line' : ''} that ${point.mayMove ? 'may move' : 'stays'}`;
}

const pickHere = onCanvas({
  label: 'Pick the line, or change what the point may do',
  keys: ['enter'],
  isEnabled: (state) => linePickOf(state).at !== null,
  run: () => {
    const state = editorStore.getState();
    const spot = spotAt(state);
    const line = lineAt(state);
    const { at } = linePickOf(state);
    if (spot?.point) {
      choosePoint(editorStore, spot.point.variable, !spot.point.mayMove);
      announce(`This point ${spot.point.mayMove ? 'stays' : 'may move'} now`);
    } else if (line) {
      pickLine(editorStore, line, at);
    }
  },
});

const letGoOfLast = onCanvas({
  label: 'Let go of the last line',
  keys: ['backspace', 'delete'],
  isEnabled: (state) => linePickOf(state).picked.length > 0,
  run: () => {
    const { pickLines, ...state } = editorStore.getState();
    const { picked } = linePickOf(state);
    const last = picked.at(-1);
    const at: PlaceOfKeys | null = last ? { kind: 'line', line: last } : null;
    pickLines({ picked: picked.slice(0, -1), at });
    announce('Line let go');
  },
});

const letGo: Action = {
  label: 'Let go of all lines',
  keys: ['escape'],
  modes: ['adjust'],
  isEnabled: (state) => {
    const { picked, open, at } = linePickOf(state);
    return picked.length > 0 || open !== null || at !== null;
  },
  run: () => {
    editorStore.getState().pickLines(NO_LINES);
    currentViewport()?.focus();
  },
};

export const LINES: readonly Action[] = [
  goToLine('Go to the next line', 'g', 1),
  goToLine('Go to the previous line', 'shift+g', -1),
  goFurther('arrowleft', 'on the left'),
  goFurther('arrowright', 'on the right'),
  goFurther('arrowup', 'above'),
  goFurther('arrowdown', 'below'),
  goToSpot('Go to the next point or end', 'e', 1),
  goToSpot('Go to the previous point or end', 'shift+e', -1),
  pickHere,
  letGoOfLast,
  letGo,
];
