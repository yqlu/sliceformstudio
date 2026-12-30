import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onAppearance } from '../../drawing/appearance.ts';
import { type EditorState, shownDesign } from '../../store/editorState.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { liftedIn } from '../../tracing/paperPick.ts';
import { setPaperReady, setPaperThere, setShownPaper } from '../../tracing/shownPaper.ts';
import { drawingAhead, type StripView, stripsOf } from '../../tracing/stripView.ts';
import { useHighlight } from '../highlights.ts';
import { currentViewport } from '../Viewport.ts';
import { PaperStage } from './PaperStage.ts';
import { whenIdle } from './whenIdle.ts';

/**
 * The strips as paper, to look at from all sides. The flat view stays behind it. In the other modes it is still there but can't be
 * seen, because making it anew takes up to half a second.
 */
export function PaperCanvas() {
  const isShown = useEditor(({ mode }) => mode.kind === 'paper');
  // Nothing in Tiles, where strips would be worked out with each edit.
  const design = useEditor((state) => (isAboutStrips(state) ? shownDesign(state) : null));
  const opened = useEditor((state) => (isAboutStrips(state) ? state.opened : null));
  const [last, setLast] = useState(opened);
  /** Whether 3D has broken while someone looked at it, or while it was only prepared. Then, nobody has to know. */
  const [broken, setBroken] = useState<'seen' | 'unseen' | null>(null);
  const [tries, setTries] = useState(0);
  if (opened !== null && opened !== last) {
    setLast(opened);
    setBroken(null);
  }
  const onBroken = useCallback(
    () => setBroken(editorStore.getState().mode.kind === 'paper' ? 'seen' : 'unseen'),
    [],
  );
  useEffect(() => {
    if (!isShown || !broken) return;
    if (broken === 'unseen') {
      // The graphics card can be back by now.
      setBroken(null);
      setTries((count) => count + 1);
      return;
    }
    // So the next click tries it again.
    setBroken('unseen');
    const { setMode, say } = editorStore.getState();
    setMode('strips');
    say('This browser can’t show 3D right now. Check that hardware acceleration is on.', 'error');
  }, [isShown, broken]);
  const view = design && stripsOf(design);
  // Another design begins with another camera.
  return (
    <Stage
      key={`${last} ${tries}`}
      view={view && view.strips.length > 0 ? view : null}
      isShown={isShown && view !== null}
      onBroken={onBroken}
    />
  );
}

const isAboutStrips = ({ mode }: Pick<EditorState, 'mode'>): boolean =>
  mode.kind === 'paper' || mode.kind === 'strips';

const CANVAS =
  'absolute inset-0 size-full cursor-grab touch-none bg-canvas text-strip-pointed forced-color-adjust-none active:cursor-grabbing';

interface StageProps {
  /** null if there are no strips, or if nobody is about to look at them. */
  readonly view: StripView | null;
  readonly isShown: boolean;
  readonly onBroken: () => void;
}

function Stage({ view, isShown: isMode, onBroken }: StageProps) {
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<PaperStage | null>(null);
  const pointed = useHighlight((now) => (now?.kind === 'strips' ? now : null));
  const pick = useEditor((state) => state.paperPick);
  const lifted = useMemo(() => view && liftedIn(view, pick), [view, pick]);
  const isShown = isMode && view !== null;

  useLayoutEffect(() => {
    // Its own each time: a canvas whose stage was destroyed can't have another one, and a hot reload starts it again.
    const canvas = document.createElement('canvas');
    canvas.className = CANVAS;
    // The stage shows it once there is something to see.
    canvas.style.visibility = 'hidden';
    frame.current?.append(canvas);
    try {
      stage.current = new PaperStage(canvas, onBroken, setPaperReady);
    } catch {
      canvas.remove();
      onBroken();
      return;
    }
    const own = stage.current;
    own.readColors();
    setPaperThere(true);
    return () => {
      setPaperThere(false);
      setPaperReady(false);
      own.destroy();
      canvas.remove();
      stage.current = null;
    };
  }, [onBroken]);
  // Before it is shown, so that it already looks like this then.
  useLayoutEffect(() => {
    if (lifted) stage.current?.lift(lifted);
  }, [lifted]);
  useLayoutEffect(() => {
    stage.current?.pointOut(isShown ? pointed : null);
  }, [isShown, pointed]);
  useLayoutEffect(() => {
    if (isShown && view) stage.current?.show(view, currentViewport());
    else stage.current?.hide();
    // Without strips, there is nothing to wait for.
    if (isMode && !view) setPaperReady(true);
  }, [isMode, isShown, view]);
  // What the other one of Strips and 3D will need, while nobody waits for anything
  useEffect(() => {
    if (!view) return;
    if (!isShown) return whenIdle([() => stage.current?.prepare(view)]);
    return whenIdle(drawingAhead(view.design), () => stage.current?.isResting ?? false);
  }, [isShown, view]);
  useLayoutEffect(() => {
    if (!isShown) return;
    setShownPaper(stage.current);
    return () => setShownPaper(null);
  }, [isShown]);
  useEffect(() => {
    const read = () => stage.current?.readColors();
    const system = matchMedia('(prefers-color-scheme: dark)');
    system.addEventListener('change', read);
    const stop = onAppearance(read);
    return () => {
      system.removeEventListener('change', read);
      stop();
    };
  }, []);

  return <div ref={frame} aria-hidden className="contents" />;
}
