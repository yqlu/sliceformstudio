import { shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { stripsOf, stripViewOf } from '../tracing/stripView.ts';
import { ColorList } from './ColorList.tsx';
import { DownloadPicture } from './DownloadPicture.tsx';
import { PaperSettings, StripSettings } from './StripSettings.tsx';

/** What the palette is for tiles: the colors to paint with, and how strips look. In 3D, how the paper is cut. */
export function StripsColumn() {
  const isPaper = useEditor(({ mode }) => mode.kind === 'paper');
  const design = useEditor(shownDesign);
  const view = isPaper ? stripsOf(design) : stripViewOf(design);
  return (
    <section
      aria-label="Colors"
      className="scrollbar-thin flex h-2/5 shrink-0 flex-col overflow-y-auto border-line border-t bg-table column:h-auto column:w-palette column:border-t-0 column:border-r"
    >
      <ColorList view={view} />
      {isPaper ? (
        <PaperSettings settings={view.design.settings} />
      ) : (
        <>
          <StripSettings settings={view.design.settings} />
          <DownloadPicture view={view} />
        </>
      )}
    </section>
  );
}
