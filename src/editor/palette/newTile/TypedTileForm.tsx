import { type FormEvent, useMemo, useRef, useState } from 'react';
import { roundTo } from '../../../core/geometry/numeric.ts';
import { shapeEdges, shapeVertices } from '../../../core/model/shape.ts';
import type { TileDef, TileShape } from '../../../core/model/tile.ts';
import {
  isBlank,
  readOutline,
  type TypedTile,
  type TypedTileError,
  typedTileDef,
} from '../../../core/typed/newTileDef.ts';
import { applySuggestions, suggestValues } from '../../../core/typed/suggestValues.ts';
import { newId, useEditor } from '../../store/editorStore.ts';
import { typedTileMessage } from '../../text/typedTileMessage.ts';
import { TextField } from '../../ui/text-field.tsx';
import { type Closing, closingOf } from './closing.ts';
import { Examples } from './Examples.tsx';
import { OutlineDrawing } from './OutlineDrawing.tsx';
import { ReadNumbers } from './ReadNumbers.tsx';
import { SuggestedValues } from './SuggestedValues.tsx';
import { decimalWithComma, outlineSoFar } from './typedSoFar.ts';
import { useSettled } from './useSettled.ts';

interface TypedTileFormProps {
  /** For the button that submits it, which is somewhere else. */
  readonly id: string;
  readonly typed: TypedTile;
  readonly onChange: (typed: TypedTile) => void;
  readonly onAdd: (def: TileDef) => void;
}

/** A tile from side lengths and angles that someone types. Everything it says follows what is typed. */
export function TypedTileForm({ id, typed, onChange, onAdd }: TypedTileFormProps) {
  const palette = useEditor(({ design }) => design.palette);
  const [settled, settle] = useSettled(typed);
  const [hasTried, setTried] = useState(false);
  const lengths = useRef<HTMLInputElement>(null);
  const angles = useRef<HTMLInputElement>(null);

  const outline = useMemo(() => readOutline(typed), [typed]);
  // What is wrong only appears after a pause, but from then on it is about what is typed right now.
  const isBlankSoFar = isBlank(settled.lengths) && isBlank(settled.angles);
  const isSettledWrong = useMemo(() => !readOutline(settled).ok, [settled]) && !isBlankSoFar;
  const error = !outline.ok && (hasTried || isSettledWrong) ? outline.error : null;
  const errorIn = (field: keyof TypedTile) =>
    error && fieldOf(error, typed) === field ? typedTileMessage(error, typed) : null;
  const { suggestions } = useMemo(() => suggestValues(settled, palette), [settled, palette]);

  /** Puts something into the fields that nobody typed. */
  const fill = (next: TypedTile) => {
    onChange(next);
    settle(next);
    lengths.current?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const made = typedTileDef(typed, newId);
    if (made.ok) return onAdd(made.value);
    setTried(true);
    const field = fieldOf(made.error, typed);
    const input = { lengths, angles }[field].current;
    input?.focus();
    if ('at' in made.error) input?.setSelectionRange(...rangeOf(made.error.at, typed[field]));
  };

  const comma = decimalWithComma(typed.lengths);
  return (
    <form id={id} onSubmit={submit} className="grid content-start gap-x-6 gap-y-4 column:grid-cols-2">
      {/* With room for a suggestion, so that nothing moves when one comes. */}
      <div className="flex flex-col gap-4 column:min-h-84">
        <div className="flex flex-col gap-1.5">
          <TextField
            ref={lengths}
            label="Side lengths"
            placeholder="1, 1, 1, 1"
            help="The default side length is 1. Leave this empty if all are equal."
            value={typed.lengths}
            onChange={(text) => onChange({ ...typed, lengths: text })}
            error={errorIn('lengths')}
            {...PLAIN_TEXT}
          />
          <ReadNumbers label="Side lengths, one by one" typed={typed.lengths} marksMistake={error !== null} />
          {comma !== null && (
            <p className="text-ink-muted">
              “{comma.replace('.', ',')}” is read as two numbers. For a decimal, type {comma}.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <TextField
            ref={angles}
            label="Angles"
            placeholder="60, 120, 60, 120"
            help="Inside the tile, in degrees, from the one between sides 1 and 2 on. Leave this empty if all are equal."
            value={typed.angles}
            onChange={(text) => onChange({ ...typed, angles: text })}
            error={errorIn('angles')}
            {...PLAIN_TEXT}
          />
          <ReadNumbers
            label="Angles, one by one"
            typed={typed.angles}
            unit="°"
            marksMistake={error !== null}
          />
        </div>
        <div aria-live="polite">
          <SuggestedValues
            suggestions={suggestions}
            typed={settled}
            // Someone may have typed on in the meantime.
            onAccept={() => fill(applySuggestions(typed, suggestValues(typed, palette).suggestions))}
          />
        </div>
      </div>
      <TypedOutlineFigure
        typed={typed}
        shape={outline.ok ? outline.value.shape : null}
        isWrong={error !== null}
      />
      <Examples onPick={fill} />
    </form>
  );
}

const PLAIN_TEXT = { spellCheck: false, autoComplete: 'off' } as const;

interface TypedOutlineFigureProps {
  readonly typed: TypedTile;
  /** null if it isn't a tile yet. */
  readonly shape: TileShape | null;
  readonly isWrong: boolean;
}

/** The tile, or as much of it as is clear so far. */
function TypedOutlineFigure({ typed, shape, isWrong }: TypedOutlineFigureProps) {
  if (shape) {
    return (
      <figure>
        <OutlineDrawing corners={shapeVertices(shape)} state="closed" hasNumbers />
        <figcaption aria-live="polite" className="text-center text-ink-muted">
          {closingText(closingOf(typed, shape), shapeEdges(shape).length)}
        </figcaption>
      </figure>
    );
  }
  const corners = outlineSoFar(typed);
  return (
    <figure className="flex items-center justify-center column:min-h-56">
      {corners ? (
        <OutlineDrawing corners={corners} state={isWrong ? 'wrong' : 'open'} hasNumbers />
      ) : (
        <figcaption className="text-ink-muted">The tile appears here while you type.</figcaption>
      )}
    </figure>
  );
}

function closingText({ length, angles }: Closing, last: number): string | null {
  const changes = [
    length !== null && `side ${last} becomes ${roundTo(length, 3)} long`,
    angles &&
      `the angles at the ends of side ${last} become ${angles.map((angle) => `${roundTo(angle, 2)}°`).join(' and ')}`,
  ].filter(Boolean);
  return changes.length === 0 ? null : `To close the outline, ${changes.join(', and ')}.`;
}

/** Where to say it. */
function fieldOf(error: TypedTileError, typed: TypedTile): keyof TypedTile {
  if ('field' in error) return error.field;
  if (error.kind === 'blank' || isBlank(typed.angles)) return 'lengths';
  return error.kind === 'doesNotClose' && !isBlank(typed.lengths) ? 'lengths' : 'angles';
}

/** From a mistake to the end of the number that it is in, for selecting it. */
const rangeOf = (at: number, text: string): [start: number, end: number] => {
  const length = text.slice(at).search(/,|$/);
  return [at, at + length];
};
