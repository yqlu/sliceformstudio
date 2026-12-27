import { Copy, Pencil, RotateCw, SquarePlus, SquareSplitHorizontal, Trash2, Unlink, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { assertNever } from '../../core/brand.ts';
import { cropOf } from '../../core/crop/crop.ts';
import { gapsLike } from '../../core/gap/filler.ts';
import { gapAt } from '../../core/gap/gaps.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { ActionButton } from '../actions/ActionButton.tsx';
import { fillAlike, fillGap } from '../actions/gaps.ts';
import { beginSeam, breakPicked } from '../actions/seams.ts';
import {
  addToCanvas,
  breakSelection,
  copySelection,
  deleteSelection,
  selectNothing,
  turnRight,
} from '../actions/tiles.ts';
import { isKeptApartByCrop, joinableEdges, type PickedEdge } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { seamOf } from '../canvas/seams.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { editMotifLabel, gapName, groupLabel, seamLabel, tileNameIn } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { IconButton } from '../ui/icon-button.tsx';

/**
 * Says what is selected or what to do next, and has the buttons for it. How much room there is depends on the canvas and not
 * on the window, because a panel can take a part of that.
 */
export function SelectionBar() {
  const selection = useEditor(selectionOf);
  const { index } = useEditor(({ design }) => sceneOf(design));
  const linking = useEditor(({ switches }) => switches.linking);
  const label = labelFor(selection, index, linking);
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

function labelFor(selection: Selection, index: DesignIndex, linking: boolean): ReactNode {
  const nextStep = (picked: PickedEdge) => {
    if (joinableEdges(index, picked, linking).length > 0) return 'Pick one of the marked edges';
    if (!isKeptApartByCrop(index, picked, linking)) return 'No compatible edge on the canvas found';
    const isCropped = 'tile' in picked && cropOf(index.tile(picked.tile).group) !== null;
    return linking && isCropped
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
        <GroupLabel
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
    case 'join':
      return 'Joined edges';
    case 'gap': {
      const gap = gapAt(index, selection.edge);
      return gap && gapName(gap);
    }
    case 'seam':
      return seamLabel(selection.picked.length, seamOf(index, selection.picked));
    default:
      return assertNever(selection);
  }
}

/** Beside the buttons of a narrow bar, there is only room for how many tiles it has. */
function GroupLabel({ text }: { readonly text: string }) {
  const [, start = '', rest = text] = /^(Group of )(.+)$/.exec(text) ?? [];
  return (
    <>
      <span className="@max-[27rem]:sr-only">{start}</span>
      {rest}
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
          {index.joins(selection.group).length > 0 && (
            <ActionButton action={beginSeam} icon={SquareSplitHorizontal} side="top" />
          )}
          <CopyAndDelete />
          <Cancel />
        </>
      );
    case 'join':
      return (
        <>
          <Button look="quiet" onClick={breakSelection.run}>
            <Unlink className="size-icon" aria-hidden />
            {breakSelection.label}
          </Button>
          {index.partner(selection.edge)?.isLink === false && (
            <ActionButton action={beginSeam} icon={SquareSplitHorizontal} side="top" />
          )}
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
    case 'seam':
      return (
        <>
          <Button look="quiet" disabled={!seamOf(index, selection.picked)} onClick={breakPicked.run}>
            <Unlink className="size-icon" aria-hidden />
            {breakPicked.label}
          </Button>
          <Cancel />
        </>
      );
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
