/** What a slider offers. `initial` can lie between steps or outside the range: see snapToRange. */
export interface ParameterRange {
  readonly initial: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/**
 * The value a slider takes when it is set to `value`: rounded to as many decimals as the step has, then kept
 * within the range. So the ends of the range can be chosen exactly, even if they lie between steps.
 */
export function snapToRange({ min, max, step }: ParameterRange, value: number): number {
  if (Number.isNaN(value)) return min;
  const decimals = String(step).split('.')[1]?.length ?? 0;
  return Math.max(min, Math.min(max, Number(value.toFixed(decimals))));
}
