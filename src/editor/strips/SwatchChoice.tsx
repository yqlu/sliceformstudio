import { type KeyboardEvent, useLayoutEffect, useRef } from 'react';
import type { HexColor } from '../../core/brand.ts';
import type { Swatch } from '../tracing/swatches.ts';
import { Tooltip } from '../ui/tooltip.tsx';

/** Which way the arrow keys go, in swatches. */
const MOVES: Readonly<Record<string, readonly [right: number, down: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface SwatchChoiceProps {
  readonly label: string;
  readonly swatches: readonly Swatch[];
  /** The one that is marked. */
  readonly color: HexColor | null;
  /** Someone points at a swatch, or goes to it with the arrow keys. null once they have left all of them. */
  readonly onTry: (color: HexColor | null) => void;
  readonly onPick: (color: HexColor) => void;
  /** How the swatches are laid out, without gaps between them. */
  readonly className: string;
}

/** Colors to choose from. They are only tried out until a click, Enter or the space bar. */
export function SwatchChoice({ label, swatches, color, onTry, onPick, className }: SwatchChoiceProps) {
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Not all of them have room if they are large enough for fingers.
    group.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest' });
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    const move = MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    const options = [...(group.current?.querySelectorAll<HTMLElement>('[role=radio]') ?? [])];
    const from = options.find((option) => option.matches(':focus'));
    if (from) neighbour(from, options, move)?.focus();
  };
  const reachable = swatches.some((swatch) => swatch.color === color) ? color : swatches[0]?.color;
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      onPointerLeave={() => onTry(null)}
      onBlur={({ currentTarget, relatedTarget }) => currentTarget.contains(relatedTarget) || onTry(null)}
      className={className}
    >
      {swatches.map(({ name, color: own }) => (
        <Tooltip key={own} text={name} side="top" isPassedBy>
          {/* biome-ignore lint/a11y/useSemanticElements: arrow keys would choose real radio buttons at once */}
          <button
            type="button"
            role="radio"
            aria-label={name}
            aria-checked={own === color}
            tabIndex={own === reachable ? 0 : -1}
            onPointerMove={({ pointerType }) => pointerType !== 'touch' && onTry(own)}
            onFocus={({ currentTarget }) => currentTarget.matches(':focus-visible') && onTry(own)}
            onClick={() => onPick(own)}
            style={{ backgroundColor: own }}
            // Two frames, so that one of them stands out from any color.
            className="group relative h-6 min-w-0 forced-color-adjust-none hover:z-1 hover:outline-2 hover:outline-ink pointer-coarse:h-control"
          >
            <span className="absolute inset-0 border-2 border-ink group-not-aria-checked:hidden">
              <span className="absolute inset-0 border-2 border-popup" />
            </span>
          </button>
        </Tooltip>
      ))}
    </div>
  );
}

/** The one that lies next to another in some direction, however many there are in a row. */
function neighbour(
  from: HTMLElement,
  options: readonly HTMLElement[],
  [right, down]: readonly [number, number],
): HTMLElement | undefined {
  const { offsetWidth: width, offsetHeight: height } = from;
  const [left, top] = [from.offsetLeft + right * width, from.offsetTop + down * height];
  return options.find(
    (option) =>
      Math.abs(option.offsetLeft - left) < width / 2 && Math.abs(option.offsetTop - top) < height / 2,
  );
}
