import { lazy, Suspense } from 'react';
import { assertNever } from '../../core/brand.ts';
import type { Panel } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { loadPart } from './loadPart.ts';

const MotifPanel = lazy(() => loadPart(import('../motif/MotifPanel.tsx').then((part) => part.MotifPanel)));

/**
 * What helps with the task at hand: beside the canvas, in front of its right side on a narrow screen, or as a sheet that
 * covers the lower part of a small one.
 */
export function SidePanel() {
  const panel = useEditor((state) => state.panel);
  if (!panel) return null;
  return (
    <aside className="absolute inset-x-0 bottom-0 z-5 h-3/5 border-line border-t bg-table column:inset-y-0 column:left-auto column:h-auto column:w-panel column:border-t-0 column:border-l wide:static wide:shrink-0">
      <Suspense>
        <PanelContent panel={panel} />
      </Suspense>
    </aside>
  );
}

function PanelContent({ panel }: { readonly panel: Panel }) {
  switch (panel.kind) {
    case 'motif':
      return <MotifPanel key={panel.def} def={panel.def} />;
    default:
      return assertNever(panel.kind);
  }
}
