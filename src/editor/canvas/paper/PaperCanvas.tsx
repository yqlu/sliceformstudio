import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onAppearance } from '../../drawing/appearance.ts';
import { shownDesign } from '../../store/editorState.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { liftedIn } from '../../tracing/paperPick.ts';
import { setPaperThere, setShownPaper } from '../../tracing/shownPaper.ts';
import { type StripView, stripViewOf } from '../../tracing/stripView.ts';
import { useHighlight } from '../highlights.ts';
import { currentViewport } from '../Viewport.ts';
import { PaperStage } from './PaperStage.ts';

/**
 * The strips as paper, to look at from all sides. The flat view stays behind it. In the other modes it is still there but can't be
 * seen, because making it anew takes up to half a second.
 */
export function PaperCanvas() {
  // Nothing in other modes. In Tiles, strips would be worked out with each edit.
  const design = useEditor((state) => (state.mode.kind === 'paper' ? shownDesign(state) : null));
  const opened = useEditor((state) => (state.mode.kind === 'paper' ? state.opened : null));
  const [last, setLast] = useState(opened);
  if (opened !== null && opened !== last) setLast(opened);
  const view = design && stripViewOf(design);
  // Another design begins with another camera.
  return <Stage key={last} view={view && view.strips.length > 0 ? view : null} />;
}

const CANVAS =
  'absolute inset-0 size-full cursor-grab touch-none bg-canvas text-strip-pointed forced-color-adjust-none active:cursor-grabbing';

/** `view` is null while it can’t be seen. */
function Stage({ view }: { readonly view: StripView | null }) {
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<PaperStage | null>(null);
  const pointed = useHighlight((now) => (now?.kind === 'strips' ? now : null));
  const pick = useEditor((state) => state.paperPick);
  const lifted = useMemo(() => view && liftedIn(view, pick), [view, pick]);
  const isShown = view !== null;

  useLayoutEffect(() => {
    // Its own each time: a canvas whose stage was destroyed can't have another one, and a hot reload starts it again.
    const canvas = document.createElement('canvas');
    canvas.className = CANVAS;
    // The stage shows it once there is something to see.
    canvas.style.visibility = 'hidden';
    frame.current?.append(canvas);
    try {
      stage.current = new PaperStage(canvas);
    } catch {
      canvas.remove();
      const { setMode, say } = editorStore.getState();
      setMode('strips');
      say('This browser can’t show 3D right now. Check that hardware acceleration is on.', 'error');
      return;
    }
    const own = stage.current;
    own.readColors();
    setPaperThere(true);
    return () => {
      setPaperThere(false);
      own.destroy();
      canvas.remove();
      stage.current = null;
    };
  }, []);
  // Before it is shown, so that it already looks like this then.
  useLayoutEffect(() => {
    if (lifted) stage.current?.lift(lifted);
  }, [lifted]);
  useLayoutEffect(() => {
    stage.current?.pointOut(isShown ? pointed : null);
  }, [isShown, pointed]);
  useLayoutEffect(() => {
    if (view) stage.current?.show(view, currentViewport());
    else stage.current?.hide();
  }, [view]);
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
