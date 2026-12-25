import type { TileDefId } from '../../core/brand.ts';
import { TileDrawing } from '../drawing/TileDrawing.tsx';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { MOTIF_NAMES, tileName } from '../text/names.ts';
import { Panel } from '../ui/panel.tsx';

/** The motif of a tile definition. */
export function MotifPanel({ def: id }: { readonly def: TileDefId }) {
  const def = useEditor((state) => shownDesign(state).palette.find((other) => other.id === id));
  if (!def) return null;
  return (
    <Panel title={tileName(def.shape)} onClose={() => editorStore.getState().showPanel(null)}>
      <div className="flex justify-center rounded-control border border-line bg-canvas p-4">
        <TileDrawing def={def} size={240} />
      </div>
      <p className="mt-3 text-ink-muted">Motif: {MOTIF_NAMES[def.motif.kind]}</p>
    </Panel>
  );
}
