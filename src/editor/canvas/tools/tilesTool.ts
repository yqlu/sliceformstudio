import type { GroupId } from '../../../core/brand.ts';
import { compose, translation } from '../../../core/geometry/space.ts';
import { subtract } from '../../../core/geometry/vector.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { shownDesign } from '../../store/editorState.ts';
import { NOTHING } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { liftGroup } from '../liftGroup.ts';
import { sceneOf } from '../scene.ts';
import { type CanvasTarget, tileOf } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Drag } from '../tool.ts';

/** Selecting and moving tiles. */
export function tilesTool(store: EditorStore): CanvasTool {
  const index = () => sceneOf(shownDesign(store.getState())).index;
  const groupAt = (target: CanvasTarget): GroupId => index().tile(tileOf(target)).group.id;

  function moveGroup(group: GroupId, from: CanvasPointer): Drag {
    const lifted = liftGroup(group);
    const { toCanvas } = index().group(group);
    const movedTo = ({ at }: CanvasPointer) => {
      const { x, y } = subtract(at, from.at);
      return compose(translation<'canvas'>(x, y), toCanvas);
    };
    return {
      move: (pointer) => lifted.moveTo(movedTo(pointer)),
      drop: (pointer) => {
        lifted.putBack();
        store.getState().run({ kind: 'transformGroup', group, toCanvas: movedTo(pointer) });
      },
      cancel: lifted.putBack,
    };
  }

  return {
    hover: (pointer) => {
      const target = pointer?.target();
      if (!target) {
        highlight([]);
        return 'pan';
      }
      const isJoined = target.kind === 'edge' && index().partner(target.edge) !== undefined;
      highlight([{ ...target, tone: isJoined ? 'break' : 'hover' }]);
      return CURSORS[target.kind];
    },
    press: (pointer) => {
      const target = pointer.target();
      if (!target) return { click: () => store.getState().select(NOTHING) };
      const group = groupAt(target);
      return {
        click: () => store.getState().select({ kind: 'group', group }),
        drag: () => {
          highlight([]);
          return moveGroup(group, pointer);
        },
      };
    },
  };
}

const CURSORS: Readonly<Record<CanvasTarget['kind'], Cursor>> = {
  tile: 'move',
  edge: 'pointer',
  vertex: 'rotate',
};
