import type { Design } from '../../core/model/design.ts';
import type { Adjusted } from '../../core/optimize/adjust.ts';
import { choicesOn, type PickedLine, type PointChoice, type Relation } from '../../core/optimize/relation.ts';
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
  /** What undo leads to. */
  readonly before: Design;
  readonly made: Design;
  readonly result: Pick<Adjusted, 'firstMoved' | 'helped' | 'isContradiction' | 'broken'>;
}

export const NO_RELATIONS: Adjusting = { relations: [], choices: [], runs: [] };

/** A choice for a point ends with the lines that it was made for: once they are neither picked nor in the list. */
export function withOwnChoices(
  adjusting: Adjusting,
  design: Design,
  picked: readonly PickedLine[],
): Adjusting {
  const listed = adjusting.relations.flatMap(({ segments }): readonly PickedLine[] => segments);
  const choices = choicesOn(design, [...picked, ...listed], adjusting.choices);
  return choices === adjusting.choices ? adjusting : { ...adjusting, choices };
}

/** The run that led to the tiles as they are now. null after any change of theirs, and undo of that brings it back. */
export const lastRun = ({ runs }: Adjusting, design: Design): Run | null =>
  runs.findLast(({ made }) => sameTiles(made, design)) ?? null;

/**
 * Where the next run starts. As long as something that an earlier run was about is still in the list, that is where the lines
 * were before it, so the result is the same as if the list had been like this at once. That also takes back what this run did
 * for relations that were removed since. Once none of its relations is in the list, what it did stays.
 */
export function startOfRun({ runs, relations }: Adjusting, design: Design): Design {
  const isListed = (relation: Relation) => relations.some(({ id }) => id === relation.id);
  let start = design;
  for (const run of runs.toReversed()) {
    if (!sameTiles(run.made, start)) continue;
    if (!run.relations.some(isListed)) break;
    start = run.before;
  }
  return start;
}
