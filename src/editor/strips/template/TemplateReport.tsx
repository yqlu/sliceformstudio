import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { roundTo } from '../../../core/geometry/numeric.ts';
import type { StripSettings } from '../../../core/model/design.ts';
import type { StripOnSheet } from '../../../core/trace/cutTemplate.ts';
import type { FinishedPiece } from '../../../core/trace/finishedSize.ts';
import { mmOnPaper } from '../../../core/trace/paper.ts';
import type { Strip } from '../../../core/trace/strip.ts';
import { stripTotals } from '../../../core/trace/stripTotals.ts';
import { pieceName } from '../texts.ts';
import { fittingMessage, problemMessage, problemsOf } from './problems.ts';
import { shownMm } from './sizes.ts';

interface ProblemsProps {
  readonly strips: readonly StripOnSheet[];
  readonly settings: StripSettings;
}

/** What doesn't work out, and what to do about it. If all is well, it says that in the same place, so that less moves. */
export function Problems({ strips, settings }: ProblemsProps) {
  const problems = problemsOf(strips, settings);
  return (
    <div role="status">
      {problems.length === 0 && <p className="text-ink-muted">{fittingMessage(strips.length)}</p>}
      {problems.map((problem) => (
        <p key={problem.kind} className="flex gap-1.5">
          <CircleAlert className="mt-px size-icon shrink-0 text-danger" aria-hidden />
          {problemMessage(problem, strips.length)}
        </p>
      ))}
    </div>
  );
}

interface NumbersProps {
  /** Those of the template. */
  readonly strips: readonly Strip[];
  /** Of all strips of the design. */
  readonly finished: FinishedPiece | null;
  readonly settings: StripSettings;
}

/** What someone wants to know before they cut, as it will be on paper. */
export function Numbers({ strips, finished, settings }: NumbersProps) {
  const { longestStrip, shortestSegment } = stripTotals(strips);
  const onPaper = (length: number) => roundTo(mmOnPaper(length, settings), 1);
  const hasStrips = strips.length > 0;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 column:grid-cols-[auto_auto_auto_1fr]">
      <Entry name="Strips">{strips.length}</Entry>
      <Entry name="Longest strip">{hasStrips ? mm(onPaper(longestStrip)) : '–'}</Entry>
      <Entry name="Shortest distance between cuts">{hasStrips ? mm(onPaper(shortestSegment)) : '–'}</Entry>
      <Entry name={pieceName(finished ?? { isOneOfSeveral: false, isLinked: false })}>
        {finished
          ? `${onPaper(finished.length)}\u00a0×\u00a0${mm(onPaper(finished.width))}, ${mm(shownMm(settings.stripHeight))}\u00a0high`
          : '–'}
      </Entry>
    </dl>
  );
}

/** Never on two lines. */
const mm = (value: number): string => `${value}\u00a0mm`;

const Entry = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
  <div>
    <dt className="text-ink-muted text-small">{name}</dt>
    <dd className="font-medium tabular-nums select-text">{children}</dd>
  </div>
);
