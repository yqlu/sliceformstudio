import { Copy, Pencil, RotateCw, SquarePlus, Trash2, Unlink, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { assertNever } from '../../core/brand.ts';
import { cropOf } from '../../core/crop/crop.ts';
import { gapsLike } from '../../core/gap/filler.ts';
import { gapAt } from '../../core/gap/gaps.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { ActionButton } from '../actions/ActionButton.tsx';
import { fillAlike, fillGap } from '../actions/gaps.ts';
import { breakPicked, detachTile, switchShape } from '../actions/seams.ts';
import { addToCanvas, copySelection, deleteSelection, selectNothing, turnRight } from '../actions/tiles.ts';
import { type Fitting, type PickedEdge, useFitting, waitingEdge, whyNoneFits } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { seamOf } from '../canvas/seams.ts';
import { type Switches, selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { editMotifLabel, gapName, groupLabel, SPLITS, seamLabel, tileNameIn } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { IconButton } from '../ui/icon-button.tsx';

/**
 * Says what is selected or what to do next, and has the buttons for it. How much room there is depends on the canvas and not
 * on the window, because a panel can take a part of that.
 */
export function SelectionBar() {
  const selection = useEditor(selectionOf);
  const { index } = useEditor(({ design }) => sceneOf(design));
  const switches = useEditor((state) => state.switches);
  const fitting = useFitting(index, waitingEdge(selection), switches);
  const label = labelFor(selection, index, switches, fitting);
  const look = 'pointer-events-auto flex min-w-0 items-center border-line bg-popup column:mx-auto';
  return (
    <fieldset
      aria-label="Selection"
      className={label === null ? undefined : `${look} rounded-control border`}
    >
      {/* Always there, because screen readers only read out changes in something that they know already. */}
      <p aria-live="polite" className={label === null ? undefined : 'min-w-0 truncate pr-2 pl-3'}>
        {label}
      </p>
      <Buttons selection={selection} index={index} />
    </fieldset>
  );
}

function labelFor(selection: Selection, index: DesignIndex, switches: Switches, fitting: Fitting): ReactNode {
  const nextStep = (picked: PickedEdge) => {
    if (fitting.joinable.length > 0) return 'Pick one of the marked edges';
    if (!fitting.isComplete) return 'Looking for compatible edges…';
    const why = whyNoneFits(fitting);
    if (why === 'tilesWouldOverlap') return 'No edge found where tiles wouldn’t overlap';
    if (why === null) return 'No compatible edge on the canvas found';
    const isCropped = 'tile' in picked && cropOf(index.tile(picked.tile).group) !== null;
    return switches.linking && isCropped
      ? 'This group is cropped, so its edges can’t be joined without moving tiles'
      : 'A group can’t be cropped and have edges joined without moving tiles';
  };
  switch (selection.kind) {
    case 'none':
      return null;
    case 'tileDef':
      return `${tileNameIn(index.design, index.def(selection.def))} in the palette`;
    case 'group':
      return (
        <Label
          text={groupLabel(
            index.tiles(selection.group).length,
            index.surface(selection.group).groups.length - 1,
          )}
        />
      );
    case 'edge':
      return selection.onto ? 'Press Enter to join these two edges' : nextStep(selection.edge);
    case 'paletteEdge':
      return nextStep(selection);
    case 'gap': {
      const gap = gapAt(index, selection.edge);
      return gap && gapName(gap);
    }
    case 'seam':
      return <Label text={seamLabel(selection.cut, seamOf(index, selection.cut))} />;
    default:
      return assertNever(selection);
  }
}

/** Beside the buttons of a narrow bar, there is only room for the numbers. */
const LONG_STARTS = ['Group of ', SPLITS];

function Label({ text }: { readonly text: string }) {
  const start = LONG_STARTS.find((long) => text.startsWith(long)) ?? '';
  return (
    <>
      <span className="@max-[27rem]:sr-only">{start}</span>
      {text.slice(start.length)}
    </>
  );
}

interface ButtonsProps {
  readonly selection: Selection;
  readonly index: DesignIndex;
}

function Buttons({ selection, index }: ButtonsProps) {
  switch (selection.kind) {
    case 'none':
      return null;
    case 'tileDef':
      return (
        <>
          <Button look="quiet" onClick={() => addToCanvas(selection.def)}>
            <SquarePlus className="size-icon" aria-hidden />
            <span className="sr-only @min-[27rem]:not-sr-only">Add to canvas</span>
          </Button>
          <CopyAndDelete />
          <Cancel />
        </>
      );
    case 'group':
      return (
        <>
          {selection.tile && <EditMotif def={index.tile(selection.tile).def} index={index} />}
          <ActionButton action={turnRight} icon={RotateCw} side="top" />
          {selection.tile && index.joins(selection.group).length > 0 && (
            <ActionButton action={detachTile} icon={Unlink} side="top" />
          )}
          <CopyAndDelete />
          <Cancel />
        </>
      );
    case 'gap': {
      const gap = gapAt(index, selection.edge);
      const alike = gap ? gapsLike(index, gap).length : 0;
      return (
        <>
          <Button look="quiet" onClick={fillGap.run}>
            {alike > 1 ? 'Fill' : fillGap.label}
          </Button>
          {alike > 1 && (
            <Button look="quiet" onClick={fillAlike.run}>
              Fill all {alike}
            </Button>
          )}
          <Cancel />
        </>
      );
    }
    case 'seam': {
      const seam = seamOf(index, selection.cut);
      return (
        <>
          {seam?.shape && (
            <Button look="quiet" onClick={switchShape.run}>
              {seam.shape === 'loop' ? 'Run to the outline' : 'Close the loop'}
            </Button>
          )}
          <Button look="quiet" disabled={!seam} onClick={breakPicked.run}>
            <Unlink className="size-icon" aria-hidden />
            {breakPicked.label}
          </Button>
          <Cancel />
        </>
      );
    }
    case 'edge':
    case 'paletteEdge':
      return <Cancel />;
    default:
      return assertNever(selection);
  }
}

const CopyAndDelete = () => (
  <>
    <ActionButton action={copySelection} icon={Copy} side="top" />
    <ActionButton action={deleteSelection} icon={Trash2} side="top" />
  </>
);

/** Escape does the same, but fingers have none. */
const Cancel = () => <ActionButton action={selectNothing} icon={X} side="top" />;

const EditMotif = ({ def, index }: { readonly def: TileDef; readonly index: DesignIndex }) => (
  <IconButton
    icon={Pencil}
    label={editMotifLabel(tileNameIn(index.design, def))}
    side="top"
    onClick={() => editorStore.getState().showPanel({ kind: 'motif', def: def.id })}
  />
);
