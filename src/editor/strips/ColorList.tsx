import { Eraser, Plus } from 'lucide-react';
import { type KeyboardEvent, useCallback, useMemo, useRef, useState } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { useHighlight } from '../canvas/highlights.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { paint, unpaintAll } from '../tracing/painting.ts';
import { liftedIn, liftStrip } from '../tracing/paperPick.ts';
import { type StripKey, type StripView, stripViewOf } from '../tracing/stripView.ts';
import { announce } from '../ui/announcements.tsx';
import { Button } from '../ui/button.tsx';
import { Popover } from '../ui/popover.tsx';
import { ColorCard } from './ColorCard.tsx';
import { ColorPicker, type ColorPickerHandle } from './ColorPicker.tsx';
import { useDragging } from './dragging.ts';
import { usePicking } from './picking.ts';
import { dragIn, listedColors } from './places.ts';
import { type PointedOut, stripsPointedAt, usePointing, usePointOut } from './pointing.ts';
import { RowDrags } from './rowDrag.tsx';
import { LiftedRow, lengthOf, ROW_HELP } from './StripRow.tsx';
import { stripName, unpaintedMessage } from './texts.ts';

/**
 * The colors of the design, and their strips in the order in which they are cut. The one that is pressed is the brush. "Not
 * painted" is one of them, and takes colors off. In 3D, nobody paints, and the one that is pressed is lifted.
 */
export function ColorList({ view }: { readonly view: StripView }) {
  const { design } = view;
  const isPaper = useEditor(({ mode }) => mode.kind === 'paper');
  const brush = useEditor((state) => state.brush);
  const pick = useEditor((state) => state.paperPick);
  const cards = useMemo(() => (isPaper ? view.colors : listedColors(view, brush)), [isPaper, view, brush]);
  const list = useRef<HTMLUListElement>(null);
  const otherColor = useRef<HTMLButtonElement>(null);
  const openPicker = useRef<ColorPickerHandle>(null);
  const [opened, setOpened] = useState<ReadonlySet<HexColor | null>>(new Set());
  const { pointed, pointAt, handlers } = usePointing();
  const { drag, ...onDrag } = useDragging({ list, cards, opened, pointAt });
  const { picking, trial, ...picker } = usePicking((from, to) => {
    if (opened.has(from)) setOpened(new Set([...opened, to]));
    if (pick?.kind === 'color' && pick.color === from)
      editorStore.getState().setPaperPick({ kind: 'color', color: to });
  });

  const shown = useMemo((): PointedOut | null => {
    if (drag)
      return {
        kind: 'strips',
        strips: [drag.strip],
        ...(drag.to ? { as: drag.to.color } : {}),
      };
    if (trial) return { kind: 'strips', ...trial };
    const strips = stripsPointedAt(cards, pointed);
    return strips.length > 0 ? { kind: 'strips', strips } : null;
  }, [drag, trial, cards, pointed]);
  usePointOut(shown);
  const underPointer = useHighlight((now) => (now?.kind === 'paint' ? now.strip : null));
  const liftedStrip = useMemo(
    () => (isPaper && pick?.kind === 'strip' ? (liftedIn(view, pick)[0] ?? null) : null),
    [isPaper, view, pick],
  );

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
        <ul
          ref={list}
          data-dragging={(drag && drag.by !== 'keyboard') || undefined}
          {...handlers}
          onKeyDown={drag ? undefined : goAlongRows}
        >
          {cards.map((card) => {
            const { color, strips } = card;
            const isOpen = opened.has(color) && strips.length > 0;
            return (
              <ColorCard
                key={color}
                color={color}
                strips={strips}
                isPaper={isPaper}
                isPressed={
                  isPaper
                    ? pick?.kind === 'color' && pick.color === color && strips.length > 0
                    : color === brush
                }
                liftedStrip={strips.some(({ key }) => key === liftedStrip) ? liftedStrip : null}
                underPointer={strips.some(({ key }) => key === underPointer) ? underPointer : null}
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
        {isPaper ? 'Enter lifts the strip, or puts it back.' : 'Enter shows the strip on the canvas.'} The
        space bar picks it up, to move it to another place or color.
      </p>
      <div
        className={`flex flex-col items-start border-line border-b p-1 max-column:flex-row ${isPaper && view.colors.length < 2 ? 'hidden' : ''}`}
      >
        {!isPaper && (
          <Button
            ref={otherColor}
            look="quiet"
            aria-expanded={picking !== null && !picking.isOnCard}
            onClick={({ currentTarget }) => picker.toggle(null, currentTarget)}
          >
            <Plus className="size-icon" aria-hidden />
            Other color
          </Button>
        )}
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
            Remove all colors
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

/** In 3D, the arrow keys lift one strip after the other, for hands that are busy with paper. */
function goAlongRows(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-row]') : null;
  if (!step || !row || editorStore.getState().mode.kind !== 'paper') return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const next = rows[rows.indexOf(row) + step];
  const strip = next?.dataset.row;
  if (!next || !strip) return;
  event.preventDefault();
  next.querySelector('button')?.focus();
  liftStrip(strip, false);
}

/** Its card never goes away. In 3D there may be none, but always a card. */
const focusOnBrush = (list: HTMLElement | null): void =>
  (list?.querySelector<HTMLElement>('[aria-pressed=true]') ?? list?.querySelector('button'))?.focus();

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
