import { roundTo } from '../../../core/geometry/numeric.ts';
import { type ReadEntry, readSoFar } from './typedSoFar.ts';

interface ReadNumbersProps {
  readonly label: string;
  readonly typed: string;
  readonly unit?: string;
  /** Whether to mark what can't be read. While someone types, that may be about to make sense. */
  readonly marksMistake: boolean;
}

/** How a typed list was understood, number by number. */
export function ReadNumbers({ label, typed, unit = '', marksMistake }: ReadNumbersProps) {
  const { entries, unclear } = readSoFar(typed);
  return (
    <ol aria-label={label} className="flex min-h-6 flex-wrap gap-1 tabular-nums">
      {entries.map((entry, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: its place is all that an entry is known by
        <li key={i} className={`${CHIP} border-line`}>
          <span className="text-ink-muted text-small">{i + 1}</span>
          {meaningOf(entry, unit)}
        </li>
      ))}
      {unclear !== null && marksMistake && (
        <li className={`${CHIP} border-danger text-danger`}>
          <span className="text-small">{entries.length + 1}</span>
          {unclear || '?'}
        </li>
      )}
    </ol>
  );
}

const CHIP = 'flex h-6 items-center gap-1.5 rounded-control border px-1.5';

function meaningOf({ text, value }: ReadEntry, unit: string): string {
  const typed = text.replace(/\s*[°º]$/, '');
  return Number(typed) === value ? `${typed}${unit}` : `${typed} = ${roundTo(value, 3)}${unit}`;
}
