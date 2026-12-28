import { X } from 'lucide-react';
import { memo } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { apply } from '../../core/geometry/space.ts';
import type { StripSettings } from '../../core/model/design.ts';
import { mmOnPaper } from '../../core/trace/paper.ts';
import { totalLength } from '../../core/trace/stripTotals.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { liftStrip } from '../tracing/paperPick.ts';
import { type ShownStrip, type StripKey, stripViewOf } from '../tracing/stripView.ts';
import { IconButton } from '../ui/icon-button.tsx';
import { useRowDrag } from './rowDrag.tsx';
import { SwatchBox } from './SwatchBox.tsx';
import { stripName } from './texts.ts';

/** The element that tells screen readers what can be done with a row. */
export const ROW_HELP = 'strip-row-help';

interface StripRowProps {
  readonly strip: StripKey;
  readonly number: number;
  /** See lengthOf. */
  readonly length: number;
  /** On the canvas. */
  readonly isUnderPointer: boolean;
  /** Whether it is lifted in 3D. null in Strips, where a click selects nothing. */
  readonly isPressed: boolean | null;
  /** It is on its way to another place, so it leaves no room here. */
  readonly isLifted: boolean;
  /** null if it has no color that could be taken off. */
  readonly onUnpaint: ((strip: StripKey, button: HTMLElement) => void) | null;
}

/** A strip in the list of its color. */
export const StripRow = memo(function StripRow(props: StripRowProps) {
  const { strip, number, length, isUnderPointer, isPressed, isLifted, onUnpaint } = props;
  const handle = useRowDrag(strip);
  return (
    <li
      data-row={strip}
      // Not hidden, because it would lose the keyboard then, and screen readers would keep the arrow keys for themselves.
      className={`relative flex items-center ${isPressed ? 'bg-accent-soft' : 'hover:bg-hover'} ${isLifted ? 'h-0 overflow-hidden' : 'h-control'}`}
    >
      {isUnderPointer && <Mark />}
      <button
        {...handle}
        type="button"
        aria-describedby={ROW_HELP}
        aria-pressed={isPressed ?? undefined}
        onClick={() => (isPressed === null ? bringIntoView(strip) : liftStrip(strip))}
        className="flex h-full min-w-0 flex-1 cursor-grab items-center pr-2 pl-10 text-left -outline-offset-2"
      >
        <RowText number={number} length={length} />
      </button>
      {onUnpaint ? (
        <IconButton
          icon={X}
          label={`Take the color off strip ${number}`}
          side="right"
          onClick={({ currentTarget }) => onUnpaint(strip, currentTarget)}
        />
      ) : (
        <span className="w-control" />
      )}
    </li>
  );
});

/** At the start of what the canvas or a dragged strip is about right now. */
export const Mark = () => <span className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-accent" />;

const RowText = ({ number, length }: Pick<StripRowProps, 'number' | 'length'>) => (
  <>
    <span className="flex-1">{stripName(number)} </span>
    <span className="text-ink-muted tabular-nums">{length} mm</span>
  </>
);

interface LiftedRowProps extends Pick<StripRowProps, 'number' | 'length'> {
  /** The one that it would get. */
  readonly color: HexColor | null;
}

/** The same row while it follows the pointer. */
export const LiftedRow = ({ number, length, color }: LiftedRowProps) => (
  <span className="flex size-full items-center gap-2 rounded-control bg-popup px-2 shadow-popup">
    <SwatchBox color={color} />
    <RowText number={number} length={length} />
  </span>
);

/** On paper, in whole mm. */
export const lengthOf = (
  { strip }: Pick<ShownStrip, 'strip'>,
  settings: Pick<StripSettings, 'widthFactor'>,
): number => Math.round(mmOnPaper(totalLength(strip.lengths), settings));

function bringIntoView(strip: StripKey): void {
  const { strips, design } = stripViewOf(shownDesign(editorStore.getState()));
  const shown = strips.find(({ key }) => key === strip);
  const group = design.groups.find(({ id }) => id === shown?.ref.group);
  if (!shown || !group) return;
  const box = boxAround(shown.drawn.outline.flat().map((corner) => apply(group.toCanvas, corner)));
  if (box) currentViewport()?.reveal(box);
}
