import { apply, type Point } from '../../core/geometry/space.ts';
import type { StripView } from './stripView.ts';

/** All places where two strips are on the same level. */
export const allConflicts = ({ surfaces }: StripView): readonly Point<'canvas'>[] =>
  surfaces.flatMap(({ toCanvas, conflicts }) => conflicts.map((at) => apply(toCanvas, at)));
