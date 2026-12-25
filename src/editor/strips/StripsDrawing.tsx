import { memo, useLayoutEffect } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { type Highlight, useHighlight } from '../canvas/highlights.ts';
import { matrix } from '../drawing/paths.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { ConflictMarks } from './ConflictMarks.tsx';
import { conflictsIn } from './conflicts.ts';
import { PickedStrip, stripPathId } from './PickedStrip.tsx';
import { paint } from './painting.ts';
import { setShownStrips } from './shownStrips.ts';
import { type StripKey, stripAt, stripViewOf } from './stripView.ts';
import { UNPAINTED } from './swatches.ts';

const viewNow = () => stripViewOf(shownDesign(editorStore.getState()));

/** The strips of all groups, where the canvas has their tiles otherwise. */
export function StripsDrawing() {
  const view = stripViewOf(useEditor(shownDesign));
  const { design, strips } = view;
  useLayoutEffect(() => {
    setShownStrips({
      view: viewNow,
      at: (at, reach) => stripAt(viewNow(), at, reach),
      paint: (strip, color) => paint(strip, { color }),
    });
    return () => setShownStrips(null);
  }, []);
  return (
    // A high contrast mode would give all strips the same color.
    <g className="[forced-color-adjust:none] [stroke-linejoin:miter] [stroke-width:0.5px]">
      {design.groups.map(({ id, toCanvas }) => {
        const own = strips.filter(({ ref }) => ref.group === id);
        return (
          <g key={id} transform={matrix(toCanvas)}>
            {own.map(({ key, drawn, color }) => (
              <StripPath
                key={key}
                strip={key}
                path={drawn.path}
                color={color}
                hasOutline={design.settings.outline}
              />
            ))}
            <PickedStrip strips={own} />
            <ConflictMarks places={conflictsIn(view, id)} />
          </g>
        );
      })}
    </g>
  );
}

interface StripPathProps {
  readonly strip: StripKey;
  readonly path: string;
  readonly color: HexColor | null;
  readonly hasOutline: boolean;
}

const StripPath = memo(function StripPath({ strip, path, color, hasOutline }: StripPathProps) {
  const fill = useHighlight((now) => fillOf(now, strip, color)) ?? UNPAINTED;
  const isOutlined = useHighlight((now) =>
    now?.kind === 'strips' ? now.strips.includes(strip) : hasOutline,
  );
  return (
    <path
      id={stripPathId(strip)}
      d={path}
      data-strip={strip}
      style={{ fill }}
      className={`transition-[fill] duration-100 motion-reduce:transition-none ${isOutlined ? 'stroke-strip-line' : ''}`}
    />
  );
});

/** The color that a strip shows right now. null for that of strips without one. */
function fillOf(now: Highlight | null, strip: StripKey, color: HexColor | null): HexColor | null {
  if (now?.kind === 'paint' && now.strip === strip) return now.color;
  if (now?.kind !== 'strips') return color;
  if (!now.strips.includes(strip)) return null;
  return now.as === undefined ? color : now.as;
}
