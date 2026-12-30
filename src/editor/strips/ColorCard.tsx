import { ChevronRight, Pencil, Scissors } from 'lucide-react';
import { Fragment, memo, useEffect, useRef } from 'react';
import type { HexColor } from '../../core/brand.ts';
import type { StripSettings } from '../../core/model/design.ts';
import { editorStore } from '../store/editorStore.ts';
import { liftColor } from '../tracing/paperPick.ts';
import type { ColorOfStrips, StripKey } from '../tracing/stripView.ts';
import { colorName } from '../tracing/swatches.ts';
import { IconButton } from '../ui/icon-button.tsx';
import type { CardDrag } from './places.ts';
import { LANDING } from './rowDrag.tsx';
import { lengthOf, Mark, StripRow } from './StripRow.tsx';
import { SwatchBox } from './SwatchBox.tsx';
import { stripCount } from './texts.ts';

interface ColorCardProps extends ColorOfStrips {
  readonly isPaper: boolean;
  /** The brush, or what is lifted in 3D. */
  readonly isPressed: boolean;
  /** The strip of this color that is lifted by itself in 3D. */
  readonly liftedStrip: StripKey | null;
  /** The strip of this color that the pointer or the keyboard is on, on the canvas. */
  readonly underPointer: StripKey | null;
  readonly isOpen: boolean;
  /** The picker is there for this color. */
  readonly isChanging: boolean;
  readonly drag: CardDrag | null;
  readonly settings: Pick<StripSettings, 'widthFactor'>;
  readonly onToggle: (color: HexColor | null) => void;
  readonly onChange: (card: ColorOfStrips, button: HTMLElement) => void;
  readonly onUnpaint: (strip: StripKey, button: HTMLElement) => void;
}

/** A color, which can be the brush or lifted in 3D, and the strips that have it. */
export const ColorCard = memo(function ColorCard(props: ColorCardProps) {
  const { color, strips, isPaper, isPressed, liftedStrip, underPointer, isOpen, isChanging, drag } = props;
  const { settings, onToggle, onChange, onUnpaint } = props;
  const name = colorName(color);
  const count = stripCount(strips.length, color === null ? 'no strips' : 'no strips yet');
  const { setBrush, showDialog } = editorStore.getState();
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isPressed) header.current?.scrollIntoView({ block: 'nearest' });
  }, [isPressed]);
  const isLit = drag?.isLit ?? false;
  const isEmptyPaper = isPaper && strips.length === 0;
  const marked = underPointer ?? liftedStrip;
  return (
    <li data-color={color ?? ''} className="border-line border-b">
      <div
        ref={header}
        // The list only scrolls for a row that is held over something that scrolls along with it.
        {...(isLit ? LANDING : {})}
        className={`flex flex-wrap items-center pr-1 max-column:flex-nowrap ${isOpen ? 'sticky top-0 z-1 bg-table in-data-dragging:pointer-events-none' : 'relative'} ${isLit ? 'outline-2 outline-accent -outline-offset-2' : ''}`}
      >
        <button
          type="button"
          aria-pressed={isPressed}
          // Not disabled, or the list would not hear that the mouse is here.
          aria-disabled={isEmptyPaper || undefined}
          aria-label={`${name}, ${count}`}
          onClick={() => {
            if (!isPaper) setBrush(color);
            else if (!isEmptyPaper) liftColor(color);
          }}
          className={`absolute inset-0 -outline-offset-2 transition-colors aria-pressed:bg-accent-soft ${isEmptyPaper ? 'cursor-default' : 'hover:bg-hover'}`}
        />
        {((marked !== null && !isOpen) || isLit) && <Mark />}
        <span className="pointer-events-none relative flex h-control min-w-0 basis-full items-center gap-2 pl-3 max-column:flex-1 max-column:basis-0">
          <SwatchBox color={color} />
          <span className="truncate font-medium">{name}</span>
        </span>
        {strips.length > 0 ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-label={`${count}: ${name}`}
            onClick={() => onToggle(color)}
            className="group relative ml-1 flex h-control items-center gap-2.5 rounded-control pr-2 pl-2.5 text-ink-muted -outline-offset-2 transition-colors hover:bg-hover"
          >
            <ChevronRight className="size-icon group-aria-expanded:rotate-90" aria-hidden />
            {count}
          </button>
        ) : (
          <span className="pointer-events-none relative flex h-control items-center pl-10 text-ink-muted max-column:pr-3">
            {count}
          </span>
        )}
        <span className="pointer-events-none flex-1 max-column:hidden" />
        {color !== null && (
          <span className="relative">
            <IconButton
              icon={Pencil}
              label={`Change ${name}`}
              side="right"
              data-pencil
              aria-expanded={isChanging}
              onClick={({ currentTarget }) => onChange({ color, strips }, currentTarget)}
            />
          </span>
        )}
        {strips.length > 0 && (
          <span className="relative">
            <IconButton
              icon={Scissors}
              label={`Cutting template: ${name}`}
              side="right"
              onClick={() => showDialog({ kind: 'template', color })}
            />
          </span>
        )}
      </div>
      {isOpen && (
        // What gets the keyboard is never scrolled behind the header.
        <ol
          aria-label={`${count}: ${name}`}
          className="**:scroll-mt-[calc(2*var(--spacing-control))] max-column:**:scroll-mt-control"
        >
          {strips.map((strip, i) => (
            <Fragment key={strip.key}>
              {drag?.landing === i && <Landing />}
              <StripRow
                strip={strip.key}
                number={strip.number}
                length={lengthOf(strip, settings)}
                isUnderPointer={underPointer === strip.key}
                isPressed={isPaper ? liftedStrip === strip.key : null}
                isLifted={drag?.lifted === strip.key}
                onUnpaint={color === null ? null : onUnpaint}
              />
            </Fragment>
          ))}
          {drag?.landing === strips.length && <Landing />}
        </ol>
      )}
    </li>
  );
});

/** The room for a strip that someone drags. */
const Landing = () => <li {...LANDING} aria-hidden className="h-control bg-accent-soft" />;
