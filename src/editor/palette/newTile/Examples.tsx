import type { TileDef } from '../../../core/model/tile.ts';
import { type TypedTile, typedTileDef } from '../../../core/typed/newTileDef.ts';
import { TileDrawing } from '../../drawing/TileDrawing.tsx';
import { newId } from '../../store/editorStore.ts';

/** Tiles from the docs, with exact sizes. */
const EXAMPLES: readonly { readonly name: string; readonly typed: TypedTile }[] = [
  { name: 'Rhombus', typed: { lengths: '1, 1, 1, 1', angles: '60, 120, 60, 120' } },
  { name: 'Bowtie', typed: { lengths: '1, 1, 1, 1, 1, 1', angles: '72, 216, 72, 72, 216, 72' } },
  { name: 'Kite', typed: { lengths: 'phi, 1, 1, phi', angles: '72, 144, 72, 72' } },
  { name: 'Arrow', typed: { lengths: '1, 1, 1, 1, 1, 1', angles: '120, 120, 120, 60, 240, 60' } },
];

const defOf = (typed: TypedTile): TileDef | null => {
  const made = typedTileDef(typed, newId);
  return made.ok ? made.value : null;
};
const DRAWN = EXAMPLES.map((example) => ({ ...example, def: defOf(example.typed) }));

/** Shows how to type a tile by filling in one. */
export const Examples = ({ onPick }: { readonly onPick: (typed: TypedTile) => void }) => (
  <section aria-label="Examples" className="border-line border-t pt-3 column:col-span-2">
    <h3 className="font-medium">Examples to start from</h3>
    <ul className="mt-1 -ml-2 flex flex-wrap gap-1">
      {DRAWN.map(({ name, typed, def }) => (
        <li key={name}>
          <button
            type="button"
            onClick={() => onPick(typed)}
            className="flex h-full items-center gap-2 rounded-control p-2 transition-colors hover:bg-hover active:bg-pressed"
          >
            {def && <TileDrawing def={def} size={48} />}
            {name}
          </button>
        </li>
      ))}
    </ul>
  </section>
);
