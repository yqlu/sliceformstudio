import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { TracedGroup } from './strip.ts';
import { traceGroup } from './traceGroup.ts';

/**
 * How many traces are kept. With 1,160 tiles, one takes about 50 ms. An edit needs one before and one after it, and then strip
 * view asks for the second one again.
 */
const KEPT = 2;

interface Trace {
  readonly dependsOn: readonly unknown[];
  readonly traced: readonly TracedGroup[];
}
/** The one that was used last is at the end. */
let recent: readonly Trace[] = [];

/** All surfaces in paint order, with the strands that the motifs of their tiles make. */
export function traceDesign(design: Design): readonly TracedGroup[] {
  const { palette, groups, links, crop, settings } = design;
  const dependsOn = [palette, groups, links, crop, settings.extension];
  const isThis = (trace: Trace) => trace.dependsOn.every((part, i) => part === dependsOn[i]);
  const trace = recent.find(isThis) ?? { dependsOn, traced: traceAll(design) };
  recent = [...recent.filter((other) => other !== trace), trace].slice(-KEPT);
  return trace.traced;
}

function traceAll(design: Design): readonly TracedGroup[] {
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  return indexDesign(design).surfaces.map(({ groups: [first] }) => traceGroup(design, first, strands));
}
