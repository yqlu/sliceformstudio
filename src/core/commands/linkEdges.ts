import { err, ok, type Result } from '../brand.ts';
import type { Design, Join } from '../model/design.ts';
import { type DesignIndex, edgeOf, indexDesign } from '../model/designIndex.ts';
import type { CommandError } from './command.ts';
import { areEquallyLong, hasEdge, sameEdge } from './edges.ts';

/** Why two edges can't be linked. null if they can. */
export function linkProblem(index: DesignIndex, { a, b }: Join): CommandError | null {
  if (!hasEdge(index, a) || !hasEdge(index, b)) return { kind: 'notFound' };
  if (sameEdge(a, b)) return { kind: 'alreadyConnected' };
  if (index.partner(a) || index.partner(b)) return { kind: 'edgeAlreadyJoined' };
  return areEquallyLong(edgeOf(index, a), edgeOf(index, b)) ? null : { kind: 'edgeLengthMismatch' };
}

export function linkEdges(design: Design, link: Join): Result<Design, CommandError> {
  const problem = linkProblem(indexDesign(design), link);
  return problem ? err(problem) : ok({ ...design, links: [...design.links, link] });
}
