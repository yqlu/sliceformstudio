import { Copy, Pencil, SquarePlus, Trash2, Unlink, X } from 'lucide-react';
import { type ReactNode, useId, useLayoutEffect } from 'react';
import { assertNever } from '../../core/brand.ts';
import { cropOf } from '../../core/crop/crop.ts';
import { gapsLike } from '../../core/gap/filler.ts';
import { gapAt } from '../../core/gap/gaps.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { ActionButton } from '../actions/ActionButton.tsx';
import { detach, selectSeveral } from '../actions/detaching.ts';
import { fillAlike, fillGap } from '../actions/gaps.ts';
import { breakPicked, switchShape } from '../actions/seams.ts';
import { addToCanvas, copySelection, deleteSelection, selectNothing, turnRight } from '../actions/tiles.ts';
import { endHighlight, highlight } from '../canvas/highlights.ts';
import { type Fitting, type PickedEdge, useFitting, waitingEdge, whyNoneFits } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { seamOf } from '../canvas/seams.ts';
import { type SelectedGroup, selectedTiles, sharedDef } from '../canvas/selectedTiles.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import {
  detachLabel,
  editMotifLabel,
  gapName,
  groupLabel,
  NO_SEAM,
  partsLabel,
  tileNameIn,
  tilesLabel,
} from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { IconButton } from '../ui/icon-button.tsx';
import { TurnIcon } from '../ui/turn-icon.tsx';

/** What a part of the bar is about, and the buttons for that. */
interface Part {
  /** The name of what is selected, or what to do next. It is a button if it says what a click on it does. */
  readonly label: ReactNode;
  readonly buttons?: ReactNode;
}
const NO_PART: Part = { label: null };

/**
 * Says what is selected or what to do next, and has the buttons for it. A tile is selected along with its group, so each of them
 * has a part of its own. How much room there is depends on the canvas and not on the window, because a panel can take a part of
 * that. Where there isn't enough, one part is above the other.
 */
export function SelectionBar() {
  const selection = useEditor(selectionOf);
  const { index } = useEditor(({ design }) => sceneOf(design));
  const switches = useEditor((state) => state.switches);
  const fitting = useFitting(index, waitingEdge(selection), switches);
  const isEmpty = selection.kind === 'none';
  const look = 'pointer-events-auto flex min-w-0 rounded-control border border-line bg-popup column:mx-auto';
  return (
    <fieldset aria-label="Selection" className={isEmpty ? undefined : look}>
      {/* What is behind the parts is the line between them, wherever that is. */}
      <div className={isEmpty ? undefined : 'flex min-w-0 flex-wrap gap-px rounded-l-control bg-line'}>
        <PartOfBar {...partForTiles(selection, index)} />
        <PartOfBar {...partFor(selection, index, fitting)} />
      </div>
      {!isEmpty && (
        <div className="flex items-center border-line border-l">
          {/* Escape does the same, but fingers have none. */}
          <ActionButton action={selectNothing} icon={X} side="top" />
        </div>
      )}
    </fieldset>
  );
}

/** The text is always there, because screen readers only read out changes in something that they know already. */
function PartOfBar({ label, buttons }: Part) {
  const id = useId();
  const isEmpty = label === null;
  return (
    <fieldset
      aria-labelledby={isEmpty ? undefined : id}
      className={isEmpty ? 'sr-only' : 'flex min-w-0 grow items-center rounded-control bg-popup'}
    >
      <p
        id={id}
        aria-live="polite"
        className={isEmpty ? undefined : 'min-w-0 truncate not-has-[button]:pr-2 not-has-[button]:pl-3'}
      >
        {label}
      </p>
      {buttons}
    </fieldset>
  );
}

/** Only for a group of several tiles. A single one is the group as well, and has one part for both. */
function partForTiles(selection: Selection, index: DesignIndex): Part {
  if (selection.kind !== 'group') return NO_PART;
  const all = index.tiles(selection.group).length;
  const tiles = selectedTiles(index, selection);
  if (tiles.length === 0 || all === 1) return NO_PART;
  const def = sharedDef(tiles);
  return {
    label: tilesLabel(index.design, tiles.length, def),
    buttons: (
      <>
        <Button
          look="quiet"
          className="not-any-pointer-coarse:hidden aria-pressed:bg-accent-soft!"
          aria-pressed={selection.isSeveral ?? false}
          onClick={selectSeveral.run}
        >
          {selectSeveral.label}
        </Button>
        {def && <EditMotif def={def} index={index} />}
        {tiles.length < all && <Detach {...selection} />}
      </>
    ),
  };
}

/**
 * Pointing at it shows where the tiles would come off. It listens to `onPointerOver`, because React tells of `onPointerEnter`
 * before the canvas has heard that the mouse is gone, and the canvas would then take the mark away.
 */
function Detach({ group, tiles = [] }: SelectedGroup) {
  const show = () => highlight({ kind: 'detach', group, tiles });
  const hide = () => endHighlight('detach');
  // A key can take the button away while the mouse is on it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: with other tiles, the border is another one
  useLayoutEffect(() => hide, [tiles]);
  return (
    <ActionButton
      action={detach}
      label={detachLabel(tiles.length)}
      icon={Unlink}
      side="top"
      onPointerOver={show}
      onPointerOut={hide}
      onFocus={show}
      onBlur={hide}
    />
  );
}

function partFor(selection: Selection, index: DesignIndex, fitting: Fitting): Part {
  switch (selection.kind) {
    case 'none':
      return NO_PART;
    case 'tileDef':
      return {
        label: `${tileNameIn(index.design, index.def(selection.def))} in the palette`,
        buttons: (
          <>
            <Button look="quiet" onClick={() => addToCanvas(selection.def)}>
              <SquarePlus className="size-icon" aria-hidden />
              <span className="sr-only @min-[27rem]:not-sr-only">Add to canvas</span>
            </Button>
            <CopyAndDelete />
          </>
        ),
      };
    case 'group': {
      const { group } = selection;
      const [tile, ...others] = index.tiles(group);
      const only = others.length === 0 ? tile?.def : undefined;
      const own = only ? tileNameIn(index.design, only) : `Group of ${others.length + 1} tiles`;
      return {
        label: groupLabel(own, index.surface(group).groups.length - 1),
        buttons: (
          <>
            {only && <EditMotif def={only} index={index} />}
            <ActionButton action={turnRight} icon={TurnIcon} side="top" />
            <CopyAndDelete />
          </>
        ),
      };
    }
    case 'edge':
      return {
        label: selection.onto
          ? 'Press Enter to join these two edges'
          : nextStepFor(selection.edge, index, fitting),
      };
    case 'paletteEdge':
      return { label: nextStepFor(selection, index, fitting) };
    case 'gap': {
      const gap = gapAt(index, selection.edge);
      const alike = gap ? gapsLike(index, gap).length : 0;
      return {
        label: gap && gapName(gap),
        buttons: (
          <>
            <Button look="quiet" onClick={fillGap.run}>
              {alike > 1 ? 'Fill' : fillGap.label}
            </Button>
            {alike > 1 && (
              <Button look="quiet" onClick={fillAlike.run}>
                Fill all {alike}
              </Button>
            )}
          </>
        ),
      };
    }
    case 'seam': {
      const seam = seamOf(index, selection.cut);
      if (!seam) return { label: NO_SEAM };
      const { sizes, unit } = partsLabel(seam);
      return {
        label: (
          <Button look="quiet" className="px-3" onClick={breakPicked.run}>
            <Unlink className="size-icon" aria-hidden />
            <span>
              Split into {sizes}
              {/* Beside the other button of a narrow bar, there is no room for it. */}
              <span className="@max-[27rem]:sr-only"> {unit}</span>
            </span>
          </Button>
        ),
        buttons: seam.shape && (
          <Button look="quiet" className="rounded-none border-line border-l" onClick={switchShape.run}>
            {seam.shape === 'loop' ? 'Run to the outline' : 'Close the loop'}
          </Button>
        ),
      };
    }
    default:
      return assertNever(selection);
  }
}

function nextStepFor(picked: PickedEdge, index: DesignIndex, fitting: Fitting): string {
  if (fitting.joinable.length > 0) return 'Pick one of the marked edges';
  if (!fitting.isComplete) return 'Looking for compatible edges…';
  const why = whyNoneFits(fitting);
  if (why === 'tilesWouldOverlap') return 'No edge found where tiles wouldn’t overlap';
  if (why === null) return 'No compatible edge on the canvas found';
  const isCropped = 'tile' in picked && cropOf(index.tile(picked.tile).group) !== null;
  return isCropped
    ? 'This group is cropped, so its edges can’t be joined without moving tiles'
    : 'A group can’t be cropped and have edges joined without moving tiles';
}

const CopyAndDelete = () => (
  <>
    <ActionButton action={copySelection} icon={Copy} side="top" />
    <ActionButton action={deleteSelection} icon={Trash2} side="top" />
  </>
);

const EditMotif = ({ def, index }: { readonly def: TileDef; readonly index: DesignIndex }) => (
  <IconButton
    icon={Pencil}
    label={editMotifLabel(tileNameIn(index.design, def))}
    side="top"
    onClick={() => editorStore.getState().showPanel({ kind: 'motif', def: def.id })}
  />
);
