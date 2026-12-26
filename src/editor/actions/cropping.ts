import { defined } from '../../core/brand.ts';
import { apply, type Point } from '../../core/geometry/space.ts';
import { distance, subtract } from '../../core/geometry/vector.ts';
import type { Group } from '../../core/model/design.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { APART } from '../../core/tolerances.ts';
import { aimAt, type CropAim, canBeCropped, spotsOf } from '../canvas/crop/aim.ts';
import { pick, pickedOf } from '../canvas/crop/picked.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import type { EditorState } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nextPlace, type Step } from './nextPlace.ts';

// Cropping with the keyboard: go to a place, on from there with the arrow keys, and press Enter.

/** A place where a key does something. */
interface Place {
  readonly name: string;
  readonly at: Point<'group'>;
  readonly aim: CropAim;
}

const SPOT_NAMES = {
  center: 'Center of a tile',
  edgeMidpoint: 'Middle of an edge',
  vertex: 'Corner of a tile',
};
const KINDS = ['center', 'edgeMidpoint', 'vertex'] as const;

function inHand({ design, mode }: Pick<EditorState, 'design' | 'mode'>) {
  const index = indexDesign(design);
  return mode.kind === 'crop' && index.hasGroup(mode.group)
    ? { index, group: index.group(mode.group), at: mode.at }
    : null;
}

/** The corners of the crop come first, so that they can be taken away with a few keys. */
function placesFor(index: DesignIndex, group: Group): readonly Place[] {
  if (!canBeCropped(index, group.id)) return [];
  const picked = pickedOf(group);
  const placeAt = (name: string, at: Point<'group'>): readonly Place[] => {
    const aim = aimAt(picked, at);
    return aim ? [{ name, at, aim }] : [];
  };
  const corners = picked.flatMap((at) => placeAt('Corner of the crop', at));
  const spots = spotsOf(index, group.id);
  const others = KINDS.flatMap((kind) =>
    spots.filter((spot) => spot.kind === kind).flatMap(({ at }) => placeAt(SPOT_NAMES[kind], at)),
  );
  return [...corners, ...others.filter(({ aim }) => aim.does === 'add')];
}

const isAt =
  (at: Point<'group'> | null) =>
  (place: Place): boolean =>
    at !== null && distance(place.at, at) < APART;

function goTo(group: Group, places: readonly Place[], { name, at }: Place): void {
  editorStore.getState().aimCrop({ at });
  const viewport = currentViewport();
  // It may only have been there because nothing else had it.
  viewport?.focus();
  const box = boxAround([apply(group.toCanvas, at)]);
  if (box) viewport?.reveal(box);
  announce(`${name}, ${places.findIndex(isAt(at)) + 1} of ${places.length}`);
}

const goOn = (label: string, keys: string, step: Step): Action => ({
  label,
  keys: [keys],
  modes: ['crop'],
  onlyOnCanvas: true,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now) return;
    const places = placesFor(now.index, now.group);
    const place = places[nextPlace(places, isAt(now.at), step)];
    if (place) goTo(now.group, places, place);
  },
});

const isAtPlace = ({ mode }: EditorState): boolean => mode.kind === 'crop' && mode.at !== null;

/** As the screen shows it, however the group is turned. */
const goTowards = (direction: string, x: number, y: number): Action => ({
  label: `Go to the next place ${direction}`,
  keys: [`arrow${direction}`],
  modes: ['crop'],
  onlyOnCanvas: true,
  isEnabled: isAtPlace,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now?.at) return;
    const { index, group } = now;
    const from = apply(group.toCanvas, now.at);
    const places = placesFor(index, group);
    const ahead = places.flatMap((place) => {
      const way = subtract(apply(group.toCanvas, place.at), from);
      const [along, aside] = [way.x * x + way.y * y, Math.abs(way.x * y) + Math.abs(way.y * x)];
      return along > APART && aside <= along ? [{ place, far: along + 2 * aside }] : [];
    });
    if (ahead.length === 0) return;
    const nearest = ahead.reduce((a, b) => (b.far < a.far ? b : a));
    goTo(group, places, nearest.place);
  },
});

const atPlace = (
  label: string,
  keys: readonly string[],
  does: CropAim['does'],
  said: (corners: number) => string,
): Action => ({
  label,
  keys,
  modes: ['crop'],
  onlyOnCanvas: true,
  isEnabled: isAtPlace,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now?.at || !canBeCropped(now.index, now.group.id)) return;
    const aim = aimAt(pickedOf(now.group), now.at);
    if (aim?.does !== does) return;
    pick(editorStore, now.group.id, aim.next);
    const { group } = defined(inHand(editorStore.getState()) ?? undefined, 'group');
    announce(said(pickedOf(group).length));
  },
});

const cornersLeft = (corners: number): string =>
  corners > 2 ? `Crop with ${corners} corners` : `${corners} picked, a crop needs 3`;

export const CROPPING: readonly Action[] = [
  goOn('Go to the next place', 'g', 1),
  goOn('Go to the previous place', 'shift+g', -1),
  goTowards('left', -1, 0),
  goTowards('right', 1, 0),
  goTowards('up', 0, -1),
  goTowards('down', 0, 1),
  atPlace('Crop as far as here', ['enter'], 'add', cornersLeft),
  atPlace('Take this corner away', ['backspace', 'delete'], 'remove', cornersLeft),
  {
    label: 'Let go of the place',
    keys: ['escape'],
    modes: ['crop'],
    isEnabled: isAtPlace,
    run: () => editorStore.getState().aimCrop({ at: null }),
  },
];
