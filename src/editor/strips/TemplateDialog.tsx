import { useState } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { layOutStrips } from '../../core/trace/cutTemplate.ts';
import { finishedSize } from '../../core/trace/finishedSize.ts';
import { templateSvg } from '../../core/trace/templateSvg.ts';
import { download } from '../files/download.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import { Dialog } from '../ui/dialog.tsx';
import { type StripView, stripViewOf } from './stripView.ts';
import { colorName } from './swatches.ts';
import { DownloadForm } from './template/DownloadForm.tsx';
import { SheetPreview } from './template/SheetPreview.tsx';
import { TemplateFields } from './template/TemplateFields.tsx';
import { Numbers, Problems } from './template/TemplateReport.tsx';
import { templateName } from './template/templateName.ts';

const close = () => editorStore.getState().showDialog(null);

/** The sheet with all strips of one color, or of those without one, for a cutter. */
export function TemplateDialog({ color }: { readonly color: HexColor | null }) {
  const view = stripViewOf(useEditor(shownDesign));
  const { settings } = view.design;
  // Nothing in here changes what strips look like.
  const [finished] = useState(() => finishedSize(outlinesOf(view)));
  const strips = stripsOf(view, color);
  const placed = layOutStrips(
    strips.map(({ lengths }) => lengths),
    settings,
  );
  const save = (fileName: string) => {
    // A number may have been typed right before this, and isn't on the screen yet.
    const now = stripViewOf(shownDesign(editorStore.getState()));
    const lengths = stripsOf(now, color).map((strip) => strip.lengths);
    download(fileName, templateSvg(lengths, now.design.settings));
    close();
    editorStore.getState().say(savedMessage('saved', fileName));
  };
  return (
    <Dialog
      title={`Cutting template: ${color ? colorName(color) : 'strips that aren’t painted'}`}
      description={explanation(strips.filter(({ closed }) => closed).length)}
      size="wide"
      onClose={close}
      actions={
        <DownloadForm initialName={templateName(editorStore.getState().fileName, color)} onDownload={save} />
      }
    >
      <div className="flex flex-col gap-4">
        {/* If there is room for more than that, it stays in view while the fields scroll. */}
        <div className="z-1 -mb-2 bg-popup pb-2 [@media(height>=40rem)]:sticky [@media(height>=40rem)]:top-0">
          <SheetPreview strips={placed} settings={settings} />
        </div>
        <Problems strips={placed} settings={settings} />
        <Numbers strips={strips} finished={finished} settings={settings} />
        <TemplateFields settings={settings} />
      </div>
    </Dialog>
  );
}

const stripsOf = ({ colors }: StripView, color: HexColor | null) =>
  colors.find((one) => one.color === color)?.strips.map(({ strip }) => strip) ?? [];

/** For each group. */
const outlinesOf = ({ design, strips }: StripView) =>
  design.groups.map(({ id }) =>
    strips.filter(({ ref }) => ref.group === id).map(({ drawn }) => drawn.outline),
  );

function explanation(loops: number): string {
  const lines =
    'Black lines are slits, red lines are folds to score, and blue lines cut the strips out. Each strip stays attached at two corners.';
  if (loops === 0) return lines;
  const tabs =
    loops === 1
      ? 'One strip is a loop. It repeats its first part as a tab to glue.'
      : `${loops} strips are loops. They repeat their first part as a tab to glue.`;
  return `${lines} ${tabs}`;
}
