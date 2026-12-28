import { memo, useLayoutEffect, useRef } from 'react';
import type { HexColor } from '../../../core/brand.ts';
import type { Design } from '../../../core/model/design.ts';
import { matrix } from '../../drawing/paths.ts';
import { shownDesign } from '../../store/editorState.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { paint } from '../../tracing/painting.ts';
import { setShownStrips } from '../../tracing/shownStrips.ts';
import { stripLine } from '../../tracing/stripLine.ts';
import { type StripKey, stripAt, stripViewOf } from '../../tracing/stripView.ts';
import { UNPAINTED } from '../../tracing/swatches.ts';
import { type Highlight, useHighlight } from '../highlights.ts';
import { ConflictMarks } from './ConflictMarks.tsx';
import { PickedStrip, stripPathId } from './PickedStrip.tsx';

const viewNow = () => stripViewOf(shownDesign(editorStore.getState()));

/** All strips, where the canvas has their tiles otherwise. */
export function StripsDrawing() {
  // Behind the paper in 3D, nobody sees it. So it doesn't follow what changes there until somebody comes back.
  const last = useRef<Design | null>(null);
  const shown = useEditor((state) => (state.mode.kind === 'paper' && last.current) || shownDesign(state));
  useLayoutEffect(() => {
    last.current = shown;
  }, [shown]);
  const { design, surfaces } = stripViewOf(shown);
  useLayoutEffect(() => {
    setShownStrips({
      view: viewNow,
      at: (at, reach) => stripAt(viewNow(), at, reach),
      paint: (strip, color) => paint(strip, { color }),
    });
    return () => setShownStrips(null);
  }, []);
  return (
    <g className="[--strip-line-width:0.5px] [stroke-linejoin:miter] [stroke-width:var(--strip-line-width)]">
      {surfaces.map(({ group, toCanvas, strips, conflicts }) => (
        <g key={group} transform={matrix(toCanvas)}>
          {strips.map(({ key, drawn, color }) => (
            <StripPath
              key={key}
              strip={key}
              path={drawn.path}
              color={color}
              hasOutline={design.settings.outline}
            />
          ))}
          <PickedStrip strips={strips} />
          <ConflictMarks places={conflicts} />
        </g>
      ))}
    </g>
  );
}

interface StripPathProps {
  readonly strip: StripKey;
  readonly path: string;
  readonly color: HexColor | null;
  readonly hasOutline: boolean;
}

const LINES = { 'strip-line': 'stroke-strip-line', 'dark-strip-line': 'stroke-dark-strip-line' };

const StripPath = memo(function StripPath({ strip, path, color, hasOutline }: StripPathProps) {
  const fill = useHighlight((now) => fillOf(now, strip, color)) ?? UNPAINTED;
  const isPointedOut = useHighlight((now) => (now?.kind === 'strips' ? now.strips.includes(strip) : null));
  const isOutlined = isPointedOut ?? hasOutline;
  return (
    <path
      id={stripPathId(strip)}
      d={path}
      data-strip={strip}
      style={{ fill: isPointedOut === false ? 'var(--color-strip-aside)' : fill }}
      className={`transition-[fill] duration-100 motion-reduce:transition-none ${isOutlined ? LINES[stripLine(fill)] : ''}`}
    />
  );
});

/** The color that a strip shows right now, unless it is about others. null for that of strips without one. */
function fillOf(now: Highlight | null, strip: StripKey, color: HexColor | null): HexColor | null {
  if (now?.kind === 'paint' && now.strip === strip) return now.color;
  const isTriedOut = now?.kind === 'strips' && now.as !== undefined && now.strips.includes(strip);
  return isTriedOut ? now.as : color;
}
