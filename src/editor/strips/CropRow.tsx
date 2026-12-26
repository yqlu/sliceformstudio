import { useMemo } from 'react';
import type { Design } from '../../core/model/design.ts';
import { switchCrops } from '../actions/crop.ts';
import { countStrips, cropSwitch, switchedCrops } from '../tracing/crops.ts';
import { Checkbox } from '../ui/checkbox.tsx';
import { HELP, LABEL } from '../ui/field.ts';
import { stripCount } from './texts.ts';

interface CropRowProps {
  readonly design: Design;
  /** The number of strips as it is. */
  readonly count: number;
}

/** Shows a design with and without its crop. Nothing, if it has none. */
export function CropRow({ design, count }: CropRowProps) {
  const now = cropSwitch(design);
  const isOn = now?.isOn ?? false;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new color makes no other strips
  const other = useMemo(
    () =>
      now &&
      countStrips(design, new Map(switchedCrops(design, !isOn).map(({ group, crop }) => [group, crop]))),
    [design.palette, design.groups, design.links],
  );
  if (other === null) return null;
  return (
    <div className="flex flex-col gap-1 border-line border-t p-3">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is inside the label */}
      <label className="flex min-h-7 items-center gap-2 pointer-coarse:min-h-control">
        <Checkbox label="Crop" isOn={isOn} isMixed={now?.isMixed ?? false} onChange={switchCrops} />
        <span className={LABEL}>Crop</span>
      </label>
      <p className={HELP}>
        {`${stripCount(count, 'No strips')}. ${isOn ? 'Without' : 'With'} the crop there ${other === 1 ? 'is' : 'are'} ${other}.`}
      </p>
    </div>
  );
}
