import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { indexDesign } from '../../core/model/designIndex.ts';
import { whenNeeded } from '../loading/whenNeeded.tsx';
import { type EditorState, pickedStripOf, selectionOf, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { SHOWN_IN } from '../store/mode.ts';
import { usePaperThere } from '../tracing/shownPaper.ts';
import { shownStrips } from '../tracing/shownStrips.ts';
import { GroupDrawing, StrandDefinitions } from './GroupDrawing.tsx';
import { whenJoinReacts } from './justJoined.ts';
import { play, useMotion } from './motion.ts';
import { offerJoins } from './offerJoins.ts';
import { PointerInput } from './PointerInput.ts';
import { whenIdle } from './paper/whenIdle.ts';
import { boundsOf, sceneOf } from './scene.ts';
import { canvasTools } from './tools/canvasTools.ts';
import { currentViewport, setCurrentViewport, Viewport } from './Viewport.ts';

/** With more tiles than this, painting all of them can take longer than a frame has. */
const MANY_TILES = 300;

const sceneNow = () => sceneOf(shownDesign(editorStore.getState()));

/** Whether strips have other colors now, or the keyboard has gone to another one. */
const looksDifferent = (now: EditorState, before: EditorState): boolean =>
  now.mode.kind === 'strips' &&
  (shownDesign(now) !== shownDesign(before) || pickedStripOf(now) !== pickedStripOf(before));

/** Whether a click on the same tile or edge can do something else now. */
const hasOtherTiles = (now: EditorState, before: EditorState): boolean =>
  now.mode.kind === 'tiles' &&
  (selectionOf(now) !== selectionOf(before) ||
    now.design.groups !== before.design.groups ||
    now.design.links !== before.design.links);

/** Whether the mouse can be on another line now, or on a point that wasn't there. */
const hasOtherLines = (now: EditorState, before: EditorState): boolean =>
  now.mode.kind === 'adjust' &&
  (now.mode !== before.mode || now.design !== before.design || now.adjusting !== before.adjusting);

/** Whether the tool for crops does something else at the same place now. Its first points are only in the draft. */
const hasOtherCrop = (now: EditorState, before: EditorState): boolean =>
  now.mode.kind === 'crop' && (now.design !== before.design || now.draft !== before.draft);

/** Whether the keyboard has gone to another place in that tool. */
const hasOtherCropPlace = ({ mode }: EditorState, before: EditorState): boolean =>
  mode.kind === 'crop' && before.mode.kind === 'crop' && mode.at !== null && mode.at !== before.mode.at;

/** Shows the design and hands the pointer to the tool of the current mode. */
export function Canvas() {
  const container = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const opened = useEditor((state) => state.opened);

  // Before the first paint, so that a design is never seen at the wrong place.
  useLayoutEffect(() => {
    if (!container.current || !layer.current || !world.current) return;
    const viewport: Viewport = new Viewport(
      { container: container.current, layer: layer.current, world: world.current },
      {
        mayMove: (event) => input.mayPan(event),
        onView: (view) => {
          editorStore.getState().setView(view);
          input.lookAgain();
        },
        // Strips can reach beyond the tiles, and a crop can leave only a part of them.
        bounds: () => shownStrips()?.view().box ?? boundsOf(sceneNow()),
        isLarge: () => sceneNow().tiles.length > MANY_TILES,
      },
    );
    const tools = canvasTools(editorStore);
    const input: PointerInput = new PointerInput(container.current, {
      viewport: () => viewport,
      scene: sceneNow,
      tool: () => tools[editorStore.getState().mode.kind],
    });
    setCurrentViewport(viewport);
    const unsubscribe = editorStore.subscribe((state, before) => {
      // What is being dragged isn't there any more, or it is a corner of a crop that undo has changed.
      if (state.opened !== before.opened || hasOtherCrop(state, before)) input.cancel();
      if (state.mode.kind !== before.mode.kind) input.changeTool();
      else if (looksDifferent(state, before)) input.lookAway();
      else if (hasOtherCropPlace(state, before)) input.lookAway();
      else if (hasOtherTiles(state, before)) input.lookAwayAfterKey();
      if (state.brush !== before.brush || hasOtherLines(state, before) || hasOtherCrop(state, before))
        input.lookAgain();
    });
    const stopWaiting = whenJoinReacts(() => input.lookAgain());
    return () => {
      unsubscribe();
      stopWaiting();
      setCurrentViewport(null);
      input.destroy();
      viewport.destroy();
    };
  }, []);

  // The view in a file was made for a window of another size, so a design opens with all of it in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever another design was opened
  useLayoutEffect(() => currentViewport()?.fit(), [opened]);

  useEffect(() => offerJoins(editorStore), []);

  return (
    <section
      ref={container}
      data-canvas
      aria-label="Canvas"
      aria-describedby="canvas-summary canvas-help"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: shortcuts work on the selection here
      tabIndex={0}
      className="absolute inset-0 touch-none overflow-hidden bg-canvas -outline-offset-2 data-by-mouse:outline-none data-[cursor=move]:cursor-move data-[cursor=pan]:cursor-grab data-[cursor=pointer]:cursor-pointer data-[cursor=rotate]:cursor-(--cursor-rotate) data-[cursor=pan]:active:cursor-grabbing"
    >
      {/* Tiles are found by where they are. So nothing in here needs the pointer, or a new style with each cursor. */}
      <div ref={layer} className="pointer-events-none absolute inset-0 origin-top-left cursor-default">
        <svg aria-hidden className="absolute size-full overflow-visible fill-none [stroke-linejoin:round]">
          <g ref={world}>
            <Drawing />
          </g>
        </svg>
      </div>
      <Paper />
      <Texts />
    </section>
  );
}

const notWithoutCode = () => editorStore.getState().setMode('tiles');
const StripsDrawing = whenNeeded(
  async () => (await import('./strips/StripsDrawing.tsx')).StripsDrawing,
  notWithoutCode,
);
const AdjustMarks = whenNeeded(
  async () => (await import('./adjust/AdjustMarks.tsx')).AdjustMarks,
  notWithoutCode,
);
const AdjustTexts = whenNeeded(
  async () => (await import('./adjust/AdjustTexts.tsx')).AdjustTexts,
  notWithoutCode,
);
const StripsMessages = whenNeeded(
  async () => (await import('./strips/StripsMessages.tsx')).StripsMessages,
  notWithoutCode,
);
const loadPaper = () => import('./paper/PaperCanvas.tsx');
const PaperCanvas = whenNeeded(
  async () => (await loadPaper()).PaperCanvas,
  () => editorStore.getState().setMode('strips'),
  null,
  false,
);
/** Whoever looks at strips is one click away from 3D. So it is loaded and prepared then, but never for those who stay in Tiles. */
function Paper() {
  const mode = useMode();
  const isThere = usePaperThere();
  const [isLoaded, setLoaded] = useState(false);
  useEffect(() => {
    if (mode !== 'strips' || isLoaded) return;
    const load = async () => {
      const hasStrips = (shownStrips()?.view().strips.length ?? 0) > 0;
      if (hasStrips) await loadPaper().then(() => setLoaded(true));
    };
    // Nobody has asked for it. If it doesn't arrive, a click on 3D tries again and says so.
    return whenIdle([() => void load().catch(() => {})]);
  }, [mode, isLoaded]);
  return (mode === 'paper' || isLoaded || isThere) && <PaperCanvas />;
}
const useMode = () => useEditor(({ mode }) => mode.kind);

/**
 * In 3D, what was there before stays behind the paper: until that is there, and so that going back takes no time. A design that
 * opens in 3D has nothing before.
 */
function useDrawn(): 'tiles' | 'strips' | null {
  const mode = useMode();
  const opened = useEditor((state) => state.opened);
  const [last, setLast] = useState({ opened, drawn: SHOWN_IN[mode] });
  if (mode === 'paper') return last.opened === opened ? last.drawn : null;
  const drawn = SHOWN_IN[mode];
  if (last.opened !== opened || last.drawn !== drawn) setLast({ opened, drawn });
  return drawn;
}

function Drawing() {
  const mode = useMode();
  const drawn = useDrawn();
  if (drawn === null) return null;
  if (drawn === 'strips') return <StripsDrawing />;
  return (
    <>
      <Groups />
      {mode === 'adjust' && <AdjustMarks />}
    </>
  );
}
function Texts() {
  const mode = useMode();
  if (SHOWN_IN[mode] === 'strips') return <StripsMessages />;
  return mode === 'adjust' ? <AdjustTexts /> : <Summary />;
}

function Groups() {
  const scene = useEditor((state) => sceneOf(shownDesign(state)));
  const motion = useMotion();
  const index = motion ? indexDesign(motion.drawn) : scene.index;
  // Before the first paint, so that nothing is seen at its goal already.
  useLayoutEffect(() => (motion ? play(motion) : undefined), [motion]);
  return (
    <>
      <StrandDefinitions index={index} />
      {index.design.groups.map((group) => (
        <GroupDrawing key={group.id} group={group} index={index} />
      ))}
    </>
  );
}

const TILES_HELP =
  'G selects the next group, the arrow keys move it, and R turns it. E picks one of its edges. Then the arrow keys go to the edges that it fits, and Enter joins the two. F selects the next gap between tiles, and Enter fills it. T selects a tile of the selected group, Shift and T one more, Shift and the arrow keys go on from the last one, and Enter detaches them. B picks a joined edge to split the group along. The arrow keys move the last one, L closes the seam to a loop, and Enter splits the group.';
const CROPPING_HELP =
  'G goes to a place for a corner of the crop, and the arrow keys to the places around it. Enter crops as far as there, and Backspace takes a corner away.';

/** What screen readers say about the drawing, and which keys work on it. */
function Summary() {
  const { index, tiles } = useEditor((state) => sceneOf(shownDesign(state)));
  const isCropping = useMode() === 'crop';
  const count = (number: number, thing: string) => `${number} ${thing}${number === 1 ? '' : 's'}`;
  return (
    <div className="sr-only">
      <p id="canvas-summary">
        {`${count(tiles.length, 'tile')} in ${count(index.design.groups.length, 'group')}`}
      </p>
      <p id="canvas-help">{isCropping ? CROPPING_HELP : TILES_HELP}</p>
    </div>
  );
}
