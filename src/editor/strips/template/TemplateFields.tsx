import type { StripSettings } from '../../../core/model/design.ts';
import { SETTING_RANGES } from '../../../core/model/settings.ts';
import { fromMm } from '../../../core/trace/paper.ts';
import { SliderField } from '../../ui/slider-field.tsx';
import { changeSettings } from './changeSettings.ts';
import { SheetFields } from './SheetFields.tsx';
import { rangeInMm, shownMm } from './sizes.ts';

/** Everything about the template that a design keeps. */
export const TemplateFields = ({ settings }: { readonly settings: StripSettings }) => (
  <>
    <div className="grid gap-x-6 gap-y-4 column:grid-cols-3">
      <SliderField
        label="Scale"
        unit="×"
        value={settings.widthFactor}
        range={SETTING_RANGES.widthFactor}
        onChange={(widthFactor) => changeSettings({ widthFactor })}
        help="Strips keep their height."
      />
      <SliderField
        label="Strip height"
        unit="mm"
        value={shownMm(settings.stripHeight)}
        range={rangeInMm('stripHeight')}
        onChange={(mm) => changeSettings({ stripHeight: fromMm(mm) })}
      />
      <SliderField
        label="Space between strips"
        unit="mm"
        value={shownMm(settings.interSpacing)}
        range={rangeInMm('interSpacing')}
        onChange={(mm) => changeSettings({ interSpacing: fromMm(mm) })}
      />
    </div>
    <SheetFields settings={settings} />
  </>
);
