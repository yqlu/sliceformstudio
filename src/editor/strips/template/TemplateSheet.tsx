import { type ReactNode, useState } from 'react';
import type { StripSettings } from '../../../core/model/design.ts';
import { layOutStrips } from '../../../core/trace/cutTemplate.ts';
import type { StripLengths } from '../../../core/trace/strip.ts';
import { templateSvg } from '../../../core/trace/templateSvg.ts';
import { download } from '../../files/download.ts';
import { Dialog } from '../../ui/dialog.tsx';
import type { Correction } from './correction.ts';
import { DownloadForm } from './DownloadForm.tsx';
import type { Advice } from './problems.ts';
import { SheetPreview } from './SheetPreview.tsx';
import { TemplateFields } from './TemplateFields.tsx';
import { Numbers, Problems } from './TemplateReport.tsx';

interface TemplateSheetProps {
  readonly title: string;
  /** What there is to know about these strips besides what the lines mean. */
  readonly note?: string | undefined;
  readonly strips: readonly StripLengths[];
  readonly settings: StripSettings;
  readonly onChange: (settings: Partial<StripSettings>) => void;
  /** Those after the last change, which can be ahead of `settings`. */
  readonly settingsNow: () => StripSettings;
  readonly advice: Advice;
  /** More numbers next to those of the strips. */
  readonly numbers?: ReactNode;
  /** Without the ending. */
  readonly fileName: string;
  readonly onSaved: (fileName: string) => void;
  readonly onClose: () => void;
}

const LINES =
  'Black lines are slits, red lines are folds to score, and blue lines cut the strips out. Each strip stays attached at two corners.';

/** The sheet for a cutter with strips from anywhere, everything that can be changed about it, and the button to save it. */
export function TemplateSheet({
  title,
  note,
  strips,
  settings,
  onChange,
  settingsNow,
  advice,
  numbers,
  fileName,
  onSaved,
  onClose,
}: TemplateSheetProps) {
  const placed = layOutStrips(strips, settings);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const save = (name: string) => {
    download(name, templateSvg(strips, settings));
    onClose();
    onSaved(name);
  };
  return (
    <Dialog
      title={title}
      description={note ? `${LINES} ${note}` : LINES}
      size="wide"
      onClose={onClose}
      actions={
        <DownloadForm
          initialName={fileName}
          correction={correction?.settings === settings ? correction : null}
          onDownload={save}
        />
      }
    >
      <div className="flex flex-col gap-4">
        {/* If there is room for more than that, it stays in view while the fields scroll. */}
        <div className="z-1 -mb-2 bg-popup pb-2 [@media(height>=40rem)]:sticky [@media(height>=40rem)]:top-0">
          <SheetPreview strips={placed} settings={settings} />
        </div>
        <Problems strips={placed} settings={settings} advice={advice} />
        <Numbers strips={strips} settings={settings}>
          {numbers}
        </Numbers>
        <TemplateFields
          settings={settings}
          onChange={onChange}
          onCorrected={(message) => setCorrection({ message, settings: settingsNow() })}
        />
      </div>
    </Dialog>
  );
}
