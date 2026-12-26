import type { TileId } from '../../../core/brand.ts';
import { withMoved } from '../../../core/crop/pick.ts';
import { sortedBy } from '../../../core/geometry/numeric.ts';
import { apply, invert, type Point } from '../../../core/geometry/space.ts';
import { distance } from '../../../core/geometry/vector.ts';
import type { Group } from '../../../core/model/design.ts';
import { APART } from '../../../core/tolerances.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { aimAt, type CropAim, canBeCropped, spotOf } from '../crop/aim.ts';
import { pick, pickedOf } from '../crop/picked.ts';
import { highlight } from '../highlights.ts';
import type { Precision } from '../precision.ts';
import { sceneOf } from '../scene.ts';
import { reachAt, targetAt } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Drag } from '../tool.ts';

/** px on the screen. How near a corner of the crop has to be. */
const CORNER_REACH: Readonly<Record<Precision, number>> = { fine: 10, coarse: 22 };

type Move = Extract<CropAim, { does: 'move' }>;

/** Picks the corners of a crop. Every drag pans, but one that begins at such a corner. */
export function cropTool(store: EditorStore): CanvasTool {
  const scene = () => sceneOf(store.getState().design);
  /** The group that the tool is about. */
  function inHand(): Group | null {
    const { mode } = store.getState();
    const { index } = scene();
    return mode.kind === 'crop' && index.hasGroup(mode.group) ? index.group(mode.group) : null;
  }

  /**
   * Where the last click was, and what it made of the group. That place doesn't react until the mouse has been somewhere else.
   * Otherwise a new corner would turn red at once, and one that is gone would be offered again.
   */
  let clicked: {
    readonly at: Point<'group'>;
    readonly made: Group;
    readonly precision: Precision;
  } | null = null;
  const isClicked = (group: Group, at: Point<'group'>): boolean =>
    clicked?.made === group && distance(clicked.at, at) < APART;

  /** The place that a tile of the group offers. Others can lie in front of it. */
  function spotUnder(group: Group, { at, precision, screenPx }: CanvasPointer): Point<'group'> | null {
    const { index, tiles } = scene();
    const own = { index, tiles: tiles.filter(({ placed }) => placed.group === group) };
    const target = targetAt(own, at, reachAt(1 / screenPx, precision));
    return target && spotOf(index, group.id, target);
  }

  /** What a click does there. A corner is only at its place, although the center of a tile stands for all of the tile. */
  function aimUnder(group: Group, pointer: CanvasPointer): CropAim | null {
    if (!canBeCropped(scene().index, group.id)) return null;
    const picked = pickedOf(group);
    const here = apply(invert(group.toCanvas), pointer.at);
    const spot = spotUnder(group, pointer);
    const reach = CORNER_REACH[pointer.precision] * pointer.screenPx;
    const toSpot = spot ? distance(spot, here) + APART : Number.POSITIVE_INFINITY;
    const [corner] = sortedBy(picked, (other) => distance(other, here));
    if (corner && distance(corner, here) <= Math.min(reach, toSpot)) return aimAt(picked, corner);
    const aim = spot && aimAt(picked, spot);
    return aim?.does === 'add' ? aim : null;
  }

  /** A tile of another group. A click goes on with that. */
  function otherUnder(group: Group, { target }: CanvasPointer): TileId | null {
    const seen = target();
    const tile = seen?.kind === 'edge' ? seen.edge.tile : seen?.tile;
    return tile && scene().index.tile(tile).group !== group ? tile : null;
  }

  function follow(group: Group, { at, next }: CropAim, precision: Precision): void {
    // Whoever uses the mouse or a finger looks there now.
    store.getState().aimCrop({ at: null });
    pick(store, group.id, next);
    const made = inHand();
    if (at && made) clicked = { at, made, precision };
  }

  function moveCorner(group: Group, corner: Point<'group'>): Drag {
    const picked = pickedOf(group);
    const back: Move = { does: 'move', at: corner, next: picked };
    let now = back;
    const show = (aim: Move) => {
      now = aim;
      highlight({ kind: 'crop', group: group.id, aim });
    };
    show(back);
    return {
      move: (pointer) => {
        const at = spotUnder(group, pointer);
        const next = at && withMoved(picked, corner, at);
        show(next ? { does: 'move', at, next } : back);
      },
      drop: ({ precision }) => {
        highlight(null);
        if (now !== back) follow(group, now, precision);
      },
      cancel: () => highlight(null),
    };
  }

  return {
    hover: (pointer) => {
      const group = inHand();
      if (!pointer || !group) {
        // A finger leaves the canvas with each tap, and a second tap can still belong to the first one.
        if (clicked?.precision === 'fine') clicked = null;
        highlight(null);
        return 'pan';
      }
      const aim = aimUnder(group, pointer);
      if (aim?.at && isClicked(group, aim.at)) {
        highlight(null);
        return 'pan';
      }
      clicked = null;
      const other = aim ? null : otherUnder(group, pointer);
      if (aim) highlight({ kind: 'crop', group: group.id, aim });
      else highlight(other && { kind: 'tile', tile: other });
      return aim || other ? 'pointer' : 'pan';
    },
    press: (from) => {
      const group = inHand();
      if (!group) return {};
      const aim = aimUnder(group, from);
      const other = aim ? null : otherUnder(group, from);
      const { aimCrop, raise } = store.getState();
      if (other) {
        const { id } = scene().index.tile(other).group;
        return {
          click: () => {
            aimCrop({ group: id, at: null });
            raise(id);
          },
        };
      }
      if (!aim?.at) return { click: () => aimCrop({ at: null }) };
      const { at } = aim;
      return {
        click: (isDouble) => {
          const isOver = isClicked(group, at) && (isDouble || from.precision === 'fine');
          if (!isOver) follow(group, aim, from.precision);
        },
        ...(aim.does === 'remove' ? { drag: () => moveCorner(group, at) } : {}),
      };
    },
  };
}
