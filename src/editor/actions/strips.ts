import type { HexColor } from '../../core/brand.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { apply } from '../../core/geometry/space.ts';
import { distance } from '../../core/geometry/vector.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, pickedStripOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { shownStrips } from '../tracing/shownStrips.ts';
import type { ShownStrip } from '../tracing/stripView.ts';
import { colorName } from '../tracing/swatches.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nextPlace, type Step } from './nextPlace.ts';

// Painting with the keyboard: go to a strip, and press Enter.

const byNumber = (): readonly ShownStrip[] =>
  sortedBy(shownStrips()?.view().strips ?? [], ({ number }) => number);

const isPicked =
  (state: Pick<EditorState, 'mode'>) =>
  ({ ref }: ShownStrip): boolean => {
    const picked = pickedStripOf(state);
    return picked?.group === ref.group && picked.strip === ref.strip;
  };

const goToStrip = (label: string, keys: string, step: Step): Action => ({
  label,
  keys: [keys],
  modes: ['strips'],
  onlyOnCanvas: true,
  isEnabled: () => byNumber().length > 0,
  run: () => {
    const strips = byNumber();
    const strip = strips[nextPlace(strips, isPicked(editorStore.getState()), step)];
    if (!strip) return;
    editorStore.getState().pickStrip(strip.ref);
    // It may only have been there because nothing else had it, and the strip is marked as long as it is on the canvas.
    currentViewport()?.focus();
    show(strip);
    announce(`Strip ${strip.number} of ${strips.length}, ${colorName(strip.color)}`);
  },
});

const forPicked = (label: string, keys: readonly string[], run: () => void): Action => ({
  label,
  keys,
  modes: ['strips'],
  onlyOnCanvas: true,
  isEnabled: (state) => pickedStripOf(state) !== null,
  run,
});

export const STRIPS: readonly Action[] = [
  goToStrip('Go to the next strip', 'g', 1),
  goToStrip('Go to the previous strip', 'shift+g', -1),
  forPicked('Paint the strip', ['enter'], () => paintPicked(editorStore.getState().brush)),
  forPicked('Take the color off the strip', ['backspace', 'delete'], () => paintPicked(null)),
  forPicked('Let go of the strip', ['escape'], () => editorStore.getState().pickStrip(null)),
];

function paintPicked(color: HexColor | null): void {
  const strip = byNumber().find(isPicked(editorStore.getState()));
  if (!strip) return;
  shownStrips()?.paint(strip, color);
  announce(`Strip ${strip.number} is ${whatItIs(color, strip.color)}`);
}

function whatItIs(color: HexColor | null, before: HexColor | null): string {
  if (color === null) return before === null ? 'not painted' : 'not painted any more';
  const name = colorName(color);
  // A code such as #1A2B3C stays as it is.
  return name === color ? name : name.toLowerCase();
}

/** Brings all of a strip into view, or the part next to the middle if there isn't enough room for more. */
function show({ ref, drawn: { outline } }: ShownStrip): void {
  const viewport = currentViewport();
  const group = editorStore.getState().design.groups.find(({ id }) => id === ref.group);
  if (!viewport || !group) return;
  const corners = outline.flat().map((corner) => apply(group.toCanvas, corner));
  const { middle } = viewport;
  const nearest = sortedBy(corners, (corner) => distance(corner, middle)).slice(0, 1);
  const [all, part] = [boxAround(corners), boxAround(nearest)];
  const box = all && viewport.hasRoomFor(all) ? all : part;
  if (box) viewport.reveal(box);
}
