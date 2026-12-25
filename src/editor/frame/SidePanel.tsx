import { lazy, Suspense } from 'react';
import { assertNever } from '../../core/brand.ts';
import type { Panel } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';

const MotifPanel = lazy(async () => ({ default: (await import('../motif/MotifPanel.tsx')).MotifPanel }));

/**
 * What helps with the task at hand. It is on the right, or at the bottom of a small screen. Where there isn't enough room, it
 * takes the place of the palette, so that the canvas shows what happens.
 */
export function SidePanel() {
  const panel = useEditor((state) => state.panel);
  if (!panel) return null;
  return (
    <aside className="relative z-5 order-first -mt-palette-strip h-3/5 shrink-0 border-line border-t bg-table column:mt-0 column:-mr-palette column:h-auto column:w-panel column:border-t-0 column:border-r wide:order-none wide:mr-0 wide:border-r-0 wide:border-l">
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
