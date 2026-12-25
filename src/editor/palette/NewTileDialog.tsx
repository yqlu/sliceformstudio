import { useId, useState } from 'react';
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

/** The new tile has no motif yet. It is selected, so that it is easy to find and to give one. */
function add(def: TileDef): void {
  const { run, showDialog } = editorStore.getState();
  run({ kind: 'addTileDef', def }, () => ({ kind: 'tileDef', def: def.id }));
  showDialog(null);
}

export function NewTileDialog() {
  const [way, setWay] = useState<'regular' | 'typed'>('regular');
  const [sides, setSides] = useState(SIDES.initial);
  const [typed, setTyped] = useState<TypedTile>({ lengths: '', angles: '' });
  const form = useId();
  const regular = regularTileDef(sides, newId);
  const close = () => editorStore.getState().showDialog(null);
  return (
    <Dialog
      title="Add tile"
      size="wide"
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          {way === 'typed' ? (
            <Button key="typed" look="main" type="submit" form={form}>
              Add tile
            </Button>
          ) : (
            <Button key="regular" look="main" onClick={() => regular.ok && add(regular.value)}>
              Add tile
            </Button>
          )}
        </>
      }
    >
      <Tabs
        // Enough for both, so that the dialog stays where it is.
        className="column:min-h-128"
        label="Kind of tile"
        value={way}
        onChange={setWay}
        tabs={[
          {
            value: 'regular',
            label: 'Regular polygon',
            content: (
              <div className="grid gap-x-6 gap-y-4 column:grid-cols-2">
                <SliderField label="Number of sides" value={sides} range={SIDES} onChange={setSides} />
                {regular.ok && (
                  <figure>
                    <OutlineDrawing corners={shapeVertices(regular.value.shape)} state="closed" />
                    <figcaption className="text-center text-ink-muted">
                      {tileName(regular.value.shape)}
                    </figcaption>
                  </figure>
                )}
              </div>
            ),
          },
          {
            value: 'typed',
            label: 'Sides and angles',
            content: <TypedTileForm id={form} typed={typed} onChange={setTyped} onAdd={add} />,
          },
        ]}
      />
    </Dialog>
  );
}
