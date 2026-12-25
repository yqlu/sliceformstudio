import { useState } from 'react';
import { REGULAR_SIDES, regularTileDef } from '../../core/commands/newTileDef.ts';
import type { ParameterRange } from '../../core/model/parameterRange.ts';
import { TileDrawing } from '../drawing/TileDrawing.tsx';
import { editorStore, newId } from '../store/editorStore.ts';
import { tileName } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SliderField } from '../ui/slider-field.tsx';

const SIDES: ParameterRange = { ...REGULAR_SIDES, initial: 6, step: 1 };

export function NewTileDialog() {
  const [sides, setSides] = useState(SIDES.initial);
  const made = regularTileDef(sides, newId);
  const close = () => editorStore.getState().showDialog(null);
  const add = () => {
    if (made.ok) editorStore.getState().run({ kind: 'addTileDef', def: made.value });
    close();
  };
  return (
    <Dialog
      title="Add tile"
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button look="main" onClick={add}>
            Add tile
          </Button>
        </>
      }
    >
      <SliderField label="Number of sides" value={sides} range={SIDES} onChange={setSides} />
      {made.ok && (
        <figure className="mt-4 flex h-56 flex-col items-center justify-center gap-2">
          <TileDrawing def={made.value} size={180} />
          <figcaption className="text-ink-muted">{tileName(made.value.shape)}</figcaption>
        </figure>
      )}
    </Dialog>
  );
}
