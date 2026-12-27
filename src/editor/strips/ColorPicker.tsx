import { type Ref, useImperativeHandle, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { type HexColor, hexColor } from '../../core/brand.ts';
import type { StepName } from '../store/editorState.ts';
import { colorName, SWATCHES } from '../tracing/swatches.ts';
import { TextField } from '../ui/text-field.tsx';
import { recentColors, rememberColor } from './recentColors.ts';
import { SwatchChoice } from './SwatchChoice.tsx';
import { readColor } from './typedColor.ts';

const ALL_SWATCHES = SWATCHES.flat();

/** For whoever closes the picker. */
export interface ColorPickerHandle {
  /** What was typed so far counts now. */
  readonly finishTyping: () => void;
}

interface ColorPickerProps {
  readonly ref: Ref<ColorPickerHandle>;
  /** The present one. null if there is none. */
  readonly color: HexColor | null;
  /**
   * Shows a color that someone points at, types or drags to but hasn't chosen yet, or the present one again for null. If this
   * is null itself, what is typed or dragged to counts at once.
   */
  readonly onTry: ((color: HexColor | null) => void) | null;
  /** null if there was no color, and what was typed since is none any more. Choices with the same `step` are only one. */
  readonly onPick: (color: HexColor | null, step?: StepName) => void;
}

interface Typed {
  readonly text: string;
  /** Before anything was typed. */
  readonly before: HexColor | null;
  /** Someone went on, so it should be a color by now. */
  readonly isFinished: boolean;
}

/** From the first key in the square until someone goes on. Each key counts at once, but all of them are one choice. */
interface KeyVisit {
  readonly step: symbol;
  /** The last color that was chosen. */
  color: HexColor | null;
}

/** All ways to say which color. It stays the same after a choice, so that others can be tried. */
export function ColorPicker({ ref, color, onTry, onPick }: ColorPickerProps) {
  const [tried, setTried] = useState<HexColor | null>(null);
  /** null while the field shows what the color is called. */
  const [typed, setTyped] = useState<Typed | null>(null);
  const [recent, setRecent] = useState(recentColors);
  const root = useRef<HTMLDivElement>(null);
  const square = useRef<HTMLFieldSetElement>(null);
  /** null while the mouse or a finger changes the square, or nobody does. */
  const keys = useRef<KeyVisit | null>(null);

  const tryOut = (next: HexColor | null) => {
    setTried(next);
    onTry?.(next);
  };
  const pick = (next: HexColor, visit?: KeyVisit | null) => {
    setTyped(null);
    rememberColor(next, visit?.color);
    setRecent(recentColors());
    onPick(next, visit?.step);
    if (visit) visit.color = next;
  };

  const type = (text: string) => {
    const before = typed ? typed.before : color;
    setTyped({ text, before, isFinished: false });
    const read = readColor(text);
    if (onTry) tryOut(read);
    else onPick(read ?? before);
  };
  const finishTyping = () => {
    if (!typed) return;
    const read = readColor(typed.text);
    if (read) pick(read);
    else setTyped(typed.text.trim() === '' ? null : { ...typed, isFinished: true });
    tryOut(null);
  };
  useImperativeHandle(ref, () => ({ finishTyping }));

  const endChange = (next: HexColor) => {
    pick(next, keys.current);
    // The mouse can let go of it anywhere on the screen. The keyboard stays there.
    if (!keys.current && !square.current?.matches(':hover')) tryOut(null);
  };

  const shown = tried ?? color;
  const choice = { color, onTry: tryOut, onPick: (next: HexColor) => pick(next) };
  return (
    <div
      ref={root}
      className="grid w-114 max-w-full grid-cols-[1fr_9rem] gap-3 pointer-coarse:grid-cols-[1fr_8.5rem] pointer-coarse:column:grid-cols-[1fr_12rem]"
    >
      <SwatchChoice
        {...choice}
        label="Colors with a name"
        swatches={ALL_SWATCHES}
        className="col-span-full grid grid-flow-col grid-rows-5 pointer-coarse:col-span-1 pointer-coarse:row-span-2 pointer-coarse:h-0 pointer-coarse:min-h-full pointer-coarse:grid-flow-row pointer-coarse:grid-cols-5 pointer-coarse:grid-rows-none pointer-coarse:overflow-y-auto"
      />
      <fieldset
        ref={square}
        aria-label="Any color"
        onPointerDown={() => {
          keys.current = null;
        }}
        onPointerLeave={({ buttons }) => buttons === 0 && tryOut(null)}
        onKeyDown={() => {
          keys.current ??= { step: Symbol('square'), color: null };
        }}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (currentTarget.contains(relatedTarget)) return;
          keys.current = null;
          tryOut(null);
        }}
        className="row-span-2 min-w-0 pointer-coarse:row-span-1 forced-color-adjust-none [&_[role=slider]:focus-visible]:outline-2! [&_[role=slider]:focus-visible]:outline-accent! [&_[role=slider]:focus-visible]:outline-solid!"
      >
        <HexColorPicker
          color={color ?? '#808080'}
          onChange={(next) => withCode(next, onTry ? tryOut : onPick)}
          onChangeEnd={(next) => withCode(next, endChange)}
          className="h-36! w-full! pointer-coarse:column:h-60!"
        />
      </fieldset>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only hears what happens in the field */}
      <div
        // On a phone, the longest names only just have room, and the number at their end tells the shades apart.
        className="pointer-coarse:max-column:[&_input]:px-1 pointer-coarse:max-column:[&_input]:tracking-tight"
        onKeyDown={({ key }) => key === 'Enter' && finishTyping()}
        onBlur={({ relatedTarget: next }) => {
          // Otherwise the picker closes, and whoever does that finishes it.
          if (!next || root.current?.contains(next)) finishTyping();
        }}
      >
        <TextField
          label="Code or name"
          value={typed?.text ?? (shown ? colorName(shown) : '')}
          onChange={type}
          error={typed?.isFinished ? 'Type a code like #12AB9F or a name like teal.' : null}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {recent.length > 0 && (
        <SwatchChoice
          {...choice}
          label="Recent colors"
          swatches={recent.map((one) => ({ name: one, color: one }))}
          className="grid grid-cols-7 self-end pointer-coarse:col-span-full"
        />
      )}
    </div>
  );
}

function withCode(text: string, then: (color: HexColor) => void): void {
  const color = hexColor(text);
  if (color) then(color);
}
