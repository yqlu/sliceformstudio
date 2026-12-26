import type { Design } from '../../core/model/design.ts';
import type { Adjusted } from '../../core/optimize/adjust.ts';
import type { PointChoice, Relation } from '../../core/optimize/relation.ts';
import { sameTiles } from './sameTiles.ts';

/** What "Adjust lines" works with. It isn't part of the design and not saved, but stays while the design is open. */
export interface Adjusting {
  readonly relations: readonly Relation[];
  /** Points that someone has clicked. What the others do depends on the relations. */
  readonly choices: readonly PointChoice[];
  readonly runs: readonly Run[];
}

/** Something that the button did. */
export interface Run extends Pick<Adjusting, 'relations' | 'choices'> {
  /** Where the lines were before the first of the runs that follow each other. The next one starts there too. */
  readonly start: Design;
  /** What undo leads to. */
  readonly before: Design;
  readonly made: Design;
  readonly result: Pick<Adjusted, 'firstMoved' | 'helped' | 'isContradiction' | 'broken'>;
}

export const NO_RELATIONS: Adjusting = { relations: [], choices: [], runs: [] };

/** The run that led to the tiles as they are now. null after any change of theirs, and undo of that brings it back. */
export const lastRun = ({ runs }: Adjusting, design: Design): Run | null =>
  runs.findLast(({ made }) => sameTiles(made, design)) ?? null;
