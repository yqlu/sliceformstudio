import { Eraser, Plus } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { type Highlight, useHighlight } from '../canvas/highlights.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { paint, unpaintAll } from '../tracing/painting.ts';
import { type StripKey, type StripView, stripViewOf } from '../tracing/stripView.ts';
import { announce } from '../ui/announcements.tsx';
import { Button } from '../ui/button.tsx';
import { Popover } from '../ui/popover.tsx';
import { ColorCard } from './ColorCard.tsx';
import { ColorPicker, type ColorPickerHandle } from './ColorPicker.tsx';
import { useDragging } from './dragging.ts';
import { usePicking } from './picking.ts';
import { dragIn, listedColors } from './places.ts';
import { stripsPointedAt, usePointing, usePointOut } from './pointing.ts';
import { RowDrags } from './rowDrag.tsx';
import { LiftedRow, lengthOf, ROW_HELP } from './StripRow.tsx';
import { stripName, unpaintedMessage } from './texts.ts';

/**
 * The colors of the design, and their strips in the order in which they are cut. The one that is pressed is the brush. "Not
 * painted" is one of them, and takes colors off.
 */
export function ColorList({ view }: { readonly view: StripView }) {
  const { design } = view;
  const brush = useEditor((state) => state.brush);
  const cards = useMemo(() => listedColors(view, brush), [view, brush]);
  const list = useRef<HTMLUListElement>(null);
  const otherColor = useRef<HTMLButtonElement>(null);
  const openPicker = useRef<ColorPickerHandle>(null);
  const [opened, setOpened] = useState<ReadonlySet<HexColor | null>>(new Set());
  const { pointed, pointAt, handlers } = usePointing();
  const { drag, ...onDrag } = useDragging({ list, cards, opened, pointAt });
  const { picking, trial, ...picker } = usePicking((from, to) => {
    if (opened.has(from)) setOpened(new Set([...opened, to]));
  });

  const shown = useMemo((): Highlight | null => {
    if (drag) return { kind: 'strips', strips: [drag.strip], ...(drag.to ? { as: drag.to.color } : {}) };
    if (trial) return { kind: 'strips', ...trial };
    const strips = stripsPointedAt(cards, pointed);
    return strips.length > 0 ? { kind: 'strips', strips } : null;
  }, [drag, trial, cards, pointed]);
  usePointOut(shown);
  const underPointer = useHighlight((now) => (now?.kind === 'paint' ? now.strip : null));
  const colorUnderPointer = view.strips.find(({ key }) => key === underPointer)?.color;

  const toggle = useCallback(
    (color: HexColor | null) =>
      setOpened((now) => (now.has(color) ? without(now, color) : new Set([...now, color]))),
    [],
  );
  const lifted = drag && view.strips.find(({ key }) => key === drag.strip);
  return (
    <>
      <RowDrags
        drag={drag}
        {...onDrag}
        lifted={
          lifted && (
            <LiftedRow
              number={lifted.number}
              length={lengthOf(lifted, design.settings)}
              color={drag.to ? drag.to.color : lifted.color}
            />
          )
        }
      >
        <ul ref={list} data-dragging={(drag && drag.by !== 'keyboard') || undefined} {...handlers}>
          {cards.map((card) => {
            const { color, strips } = card;
            const isOpen = opened.has(color) && strips.length > 0;
            return (
              <ColorCard
                key={color}
                color={color}
                strips={strips}
                isBrush={color === brush}
                isUnderPointer={color === colorUnderPointer}
                isOpen={isOpen}
                isChanging={picking?.isOnCard === true && picker.color === color}
                drag={drag && dragIn(card, isOpen, drag)}
                settings={design.settings}
                onToggle={toggle}
                onChange={picker.toggle}
                onUnpaint={unpaint}
              />
            );
          })}
        </ul>
      </RowDrags>
      <p id={ROW_HELP} hidden>
        Enter shows the strip on the canvas. The space bar picks it up, to move it to another place or color.
      </p>
      <div className="flex flex-col items-start border-line border-b p-1 max-column:flex-row">
        <Button
          ref={otherColor}
          look="quiet"
          aria-expanded={picking !== null && !picking.isOnCard}
          onClick={({ currentTarget }) => picker.toggle(null, currentTarget)}
        >
          <Plus className="size-icon" aria-hidden />
          Other color
        </Button>
        {view.colors.length > 1 && (
          <Button
            look="quiet"
            onClick={() => {
              // This button goes away.
              focusOnBrush(list.current);
              unpaintAll();
            }}
          >
            <Eraser className="size-icon" aria-hidden />
            Take off all colors
          </Button>
        )}
      </div>
      {picking && (
        <Popover
          label={picker.onTry ? 'New color' : 'Color to paint with'}
          beside={picking.beside}
          trigger={() =>
            picking.isOnCard
              ? (list.current?.querySelector<HTMLElement>(`[data-color="${picker.color}"] [data-pencil]`) ??
                null)
              : otherColor.current
          }
          onLeave={() => openPicker.current?.finishTyping()}
          onClose={picker.close}
        >
          <ColorPicker ref={openPicker} color={picker.color} onTry={picker.onTry} onPick={picker.onPick} />
        </Popover>
      )}
    </>
  );
}

const without = <T,>(all: ReadonlySet<T>, one: T): ReadonlySet<T> =>
  new Set([...all].filter((other) => other !== one));

/** Its card never goes away. */
const focusOnBrush = (list: HTMLElement | null): void =>
  list?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();

/** The keyboard goes on to the next strip, because the row of this one goes away. */
function unpaint(strip: StripKey, button: HTMLElement): void {
  const row = button.closest('[data-row]');
  const next = row?.nextElementSibling ?? row?.previousElementSibling;
  if (next) next.querySelector<HTMLElement>('button:last-child')?.focus();
  else focusOnBrush(button.closest('ul'));
  const shown = stripViewOf(editorStore.getState().design).strips.find(({ key }) => key === strip);
  if (!shown) return;
  paint(shown, { color: null });
  announce(unpaintedMessage(stripName(shown.number)));
}
