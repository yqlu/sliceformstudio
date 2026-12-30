import { EDGE_UNIT } from '../../core/geometry/numeric.ts';
import type { StripSettings as Settings } from '../../core/model/design.ts';
import type { ParameterRange } from '../../core/model/parameterRange.ts';
import { SETTING_RANGES } from '../../core/model/settings.ts';
import { fromMm, mmOnPaper } from '../../core/trace/paper.ts';
import { editorStore } from '../store/editorStore.ts';
import { Checkbox } from '../ui/checkbox.tsx';
import { FIELDS, LABEL } from '../ui/field.ts';
import { LiveSlider } from './LiveSlider.tsx';
import { rangeInMm, shownMm } from './template/sizes.ts';

/** Without what the rounding of a computer adds: 0.29 * 100 is 28.999999999999996. */
const toPercent = (part: number): number => Math.round(part * 100);
const { extension: RANGE } = SETTING_RANGES;
const EXTENSION: ParameterRange = {
  initial: toPercent(RANGE.initial),
  min: toPercent(RANGE.min),
  max: toPercent(RANGE.max),
  step: toPercent(RANGE.step),
};

/** Those with the same `step` that follow each other quickly are one undo step. */
function change(settings: Partial<Settings>, step?: string): void {
  editorStore.getState().run({ kind: 'setSettings', settings }, undefined, step);
}

/** How strips are drawn, and how far they reach beyond their last crossing. */
export function StripSettings({ settings }: { readonly settings: Settings }) {
  const { thickness, outline } = settings;
  return (
    <div className={`${FIELDS} p-3 max-column:py-2`}>
      <LiveSlider
        label="Strip width"
        unit="px"
        value={thickness}
        range={SETTING_RANGES.thickness}
        onChange={(next) => change({ thickness: next }, 'strip width')}
        help="Only affects the image, not the cutting template."
      />
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is inside the label */}
      <label className="flex min-h-7 items-center gap-2 pointer-coarse:min-h-control">
        <Checkbox label="Outlines" isOn={outline} onChange={(isOn) => change({ outline: isOn })} />
        <span className={LABEL}>Outlines</span>
      </label>
      <ExtensionSlider settings={settings} />
    </div>
  );
}

/** What can be seen in 3D. Strip width and outlines are only about the flat drawing. */
export const PaperSettings = ({ settings }: { readonly settings: Settings }) => (
  <div className={`${FIELDS} p-3 max-column:py-2`}>
    <LiveSlider
      label="Strip height"
      unit="mm"
      value={shownMm(settings.stripHeight)}
      range={rangeInMm('stripHeight')}
      onChange={(mm) => change({ stripHeight: fromMm(mm) }, 'strip height')}
    />
    <ExtensionSlider settings={settings} />
  </div>
);

const ExtensionSlider = ({ settings }: { readonly settings: Settings }) => (
  <LiveSlider
    label="Extension"
    unit="%"
    value={toPercent(settings.extension)}
    range={EXTENSION}
    onChange={(next) => change({ extension: next / 100 }, 'extension')}
    help={`Adds ${addedMm(settings).toFixed(1)} mm of paper at each open end`}
    note={
      settings.extension === 0
        ? 'The last slits are at the very end of the paper: fine for an image, not for cutting'
        : undefined
    }
  />
);

const addedMm = ({ extension, widthFactor }: Settings): number =>
  mmOnPaper(extension * EDGE_UNIT, { widthFactor });
