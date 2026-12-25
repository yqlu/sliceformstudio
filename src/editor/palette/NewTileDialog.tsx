import { type FormEvent, useId, useState } from 'react';
import type { ParameterRange } from '../../core/model/parameterRange.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { REGULAR_SIDES, regularTileDef, type TypedTile } from '../../core/typed/newTileDef.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { tileName } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SliderField } from '../ui/slider-field.tsx';
import { Tabs } from '../ui/tabs.tsx';
import { OutlineDrawing } from './newTile/OutlineDrawing.tsx';
import { TypedTileForm } from './newTile/TypedTileForm.tsx';

const SIDES: ParameterRange = { ...REGULAR_SIDES, initial: 6, step: 1 };

interface Entered {
  readonly way: 'regular' | 'typed';
  readonly sides: number;
  readonly typed: TypedTile;
}
/** It is there again the next time, to correct it or for a similar tile. */
let lastEntered: Entered = { way: 'regular', sides: SIDES.initial, typed: { lengths: '', angles: '' } };

/** The new tile has no motif yet. It is selected, so that it is easy to find and to give one. */
function add(def: TileDef): void {
  const { run, showDialog } = editorStore.getState();
  run({ kind: 'addTileDef', def }, () => ({ kind: 'tileDef', def: def.id }));
  showDialog(null);
}

export function NewTileDialog() {
  const [{ way, sides, typed }, setEntered] = useState(lastEntered);
  const enter = (change: Partial<Entered>) => {
    lastEntered = { ...lastEntered, ...change };
    setEntered(lastEntered);
  };
  const form = useId();
  const regular = regularTileDef(sides, newId);
  const addRegular = (event: FormEvent) => {
    event.preventDefault();
    if (regular.ok) add(regular.value);
  };
  const close = () => editorStore.getState().showDialog(null);
  return (
    <Dialog
      title="Add tile"
      size="wide"
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button look="main" type="submit" form={form}>
            Add tile
          </Button>
        </>
      }
    >
      <Tabs
        // Enough for both, so that the dialog stays where it is.
        className="column:min-h-128"
        label="Kind of tile"
        value={way}
        onChange={(next) => enter({ way: next })}
        tabs={[
          {
            value: 'regular',
            label: 'Regular polygon',
            content: (
              <form
                id={form}
                onSubmit={addRegular}
                className="grid content-start gap-x-6 gap-y-4 column:grid-cols-2"
              >
                <SliderField
                  label="Number of sides"
                  value={sides}
                  range={SIDES}
                  onChange={(next) => enter({ sides: next })}
                  refusal={`Type a whole number from ${SIDES.min} to ${SIDES.max}.`}
                />
                {regular.ok && (
                  <figure>
                    <OutlineDrawing corners={shapeVertices(regular.value.shape)} state="closed" />
                    <figcaption className="text-center text-ink-muted">
                      {tileName(regular.value.shape)}
                    </figcaption>
                  </figure>
                )}
              </form>
            ),
          },
          {
            value: 'typed',
            label: 'Sides and angles',
            content: (
              <TypedTileForm
                id={form}
                typed={typed}
                onChange={(next) => enter({ typed: next })}
                onAdd={add}
              />
            ),
          },
        ]}
      />
    </Dialog>
  );
}
