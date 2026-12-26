import type { StripSettings } from '../../../core/model/design.ts';
import { SETTING_RANGES } from '../../../core/model/settings.ts';
import { fromMm } from '../../../core/trace/paper.ts';
import { SliderField } from '../../ui/slider-field.tsx';
import { type OnCorrected, templateField } from './correction.ts';
import { SheetFields } from './SheetFields.tsx';
import { rangeInMm, shownMm } from './sizes.ts';

interface TemplateFieldsProps {
  readonly settings: StripSettings;
  readonly onChange: (settings: Partial<StripSettings>) => void;
  readonly onCorrected: OnCorrected;
}

/** Everything about the template that can be changed. */
export const TemplateFields = ({ settings, onChange, onCorrected }: TemplateFieldsProps) => (
  <>
    <div className="grid gap-x-6 gap-y-4 column:grid-cols-3">
      <SliderField
        {...templateField('Scale', '×', SETTING_RANGES.widthFactor, onCorrected)}
        value={settings.widthFactor}
        onChange={(widthFactor) => onChange({ widthFactor })}
        help="Strips keep their height."
      />
      <SliderField
        {...templateField('Strip height', 'mm', rangeInMm('stripHeight'), onCorrected)}
        value={shownMm(settings.stripHeight)}
        onChange={(mm) => onChange({ stripHeight: fromMm(mm) })}
      />
      <SliderField
        {...templateField('Space between strips', 'mm', rangeInMm('interSpacing'), onCorrected)}
        value={shownMm(settings.interSpacing)}
        onChange={(mm) => onChange({ interSpacing: fromMm(mm) })}
      />
    </div>
    <SheetFields settings={settings} onChange={onChange} onCorrected={onCorrected} />
  </>
);
