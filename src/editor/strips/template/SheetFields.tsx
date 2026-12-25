import { RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { useId } from 'react';
import type { StripSettings } from '../../../core/model/design.ts';
import { fromMm } from '../../../core/trace/paper.ts';
import { fieldBox, LABEL } from '../../ui/field.ts';
import { IconButton } from '../../ui/icon-button.tsx';
import { NumberInput } from '../../ui/number-input.tsx';
import { changeSettings } from './changeSettings.ts';
import { COMMON_SHEETS, commonSheet, lyingLike } from './sheets.ts';
import { rangeInMm, shownMm } from './sizes.ts';

/** One of the common sheets, or any other size that someone types. */
export function SheetFields({ settings }: { readonly settings: StripSettings }) {
  const id = useId();
  const { printWidth, printHeight } = settings;
  const size = { width: shownMm(printWidth), height: shownMm(printHeight) };
  const common = commonSheet(size);
  const pick = (name: string) => {
    const sheet = COMMON_SHEETS.find((one) => one.name === name);
    if (!sheet) return;
    const { width, height } = lyingLike(size, sheet);
    changeSettings({ printWidth: fromMm(width), printHeight: fromMm(height) });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className={LABEL}>
        Sheet
      </label>
      <div className="min-w-44 flex-1">
        <select
          id={id}
          value={common?.name ?? OTHER}
          onChange={({ currentTarget }) => pick(currentTarget.value)}
          className={fieldBox()}
        >
          {!common && <option value={OTHER}>Other size</option>}
          {COMMON_SHEETS.map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <IconButton
        icon={printHeight > printWidth ? RectangleHorizontal : RectangleVertical}
        label="Turn the sheet"
        onClick={() => changeSettings({ printWidth: printHeight, printHeight: printWidth })}
      />
      <div className="flex items-center gap-2">
        <div className="w-24">
          <NumberInput
            label="Width of the sheet"
            unit="mm"
            value={size.width}
            range={WIDTH}
            onChange={(mm) => changeSettings({ printWidth: fromMm(mm) })}
          />
        </div>
        <span aria-hidden>×</span>
        <div className="w-24">
          <NumberInput
            label="Height of the sheet"
            unit="mm"
            value={size.height}
            range={HEIGHT}
            onChange={(mm) => changeSettings({ printHeight: fromMm(mm) })}
          />
        </div>
      </div>
    </div>
  );
}

/** No sheet has this name. */
const OTHER = '';

/** mm. Nothing can open the file of a sheet without a size, and on the way to 297 nobody means 2. */
const SMALLEST = 10;
const WIDTH = { ...rangeInMm('printWidth'), min: SMALLEST };
const HEIGHT = { ...rangeInMm('printHeight'), min: SMALLEST };
