import type { StripSettings } from '../../../core/model/design.ts';
import { SETTING_RANGES } from '../../../core/model/settings.ts';
import { fromMm } from '../../../core/trace/paper.ts';
import { SliderField } from '../../ui/slider-field.tsx';
import { changeSettings } from './changeSettings.ts';
import { type OnCorrected, templateField } from './correction.ts';
import { SheetFields } from './SheetFields.tsx';
import { rangeInMm, shownMm } from './sizes.ts';

interface TemplateFieldsProps {
  readonly settings: StripSettings;
  readonly onCorrected: OnCorrected;
}

/** Everything about the template that a design keeps. */
export const TemplateFields = ({ settings, onCorrected }: TemplateFieldsProps) => (
  <>
    <div className="grid gap-x-6 gap-y-4 column:grid-cols-3">
      <SliderField
        {...templateField('Scale', '×', SETTING_RANGES.widthFactor, onCorrected)}
        value={settings.widthFactor}
        onChange={(widthFactor) => changeSettings({ widthFactor })}
        help="Strips keep their height."
      />
      <SliderField
        {...templateField('Strip height', 'mm', rangeInMm('stripHeight'), onCorrected)}
        value={shownMm(settings.stripHeight)}
        onChange={(mm) => changeSettings({ stripHeight: fromMm(mm) })}
      />
      <SliderField
        {...templateField('Space between strips', 'mm', rangeInMm('interSpacing'), onCorrected)}
        value={shownMm(settings.interSpacing)}
        onChange={(mm) => changeSettings({ interSpacing: fromMm(mm) })}
      />
    </div>
    <SheetFields settings={settings} onCorrected={onCorrected} />
  </>
);
