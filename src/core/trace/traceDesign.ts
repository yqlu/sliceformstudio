import type { Design } from '../model/design.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { TracedGroup } from './strip.ts';
import { traceGroup } from './traceGroup.ts';

/** All groups, with the strands that the motifs of their tiles make. */
export function traceDesign(design: Design): readonly TracedGroup[] {
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  return design.groups.map(({ id }) => traceGroup(design, id, strands));
}
