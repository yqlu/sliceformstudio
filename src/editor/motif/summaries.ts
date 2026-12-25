import type { CustomTemplate } from '../../core/model/tile.ts';
import { pairsText, shared } from './templates.ts';

const MIXED = 'Mixed';

/** What the folded settings are set to. */
export function edgesSummary(templates: readonly CustomTemplate[], sides: number): string {
  return shared(templates, ({ edges }) => edgesText(edges, sides)) ?? MIXED;
}

function edgesText(edges: CustomTemplate['edges'], sides: number): string {
  if (edges.kind === 'manual') return pairsText(edges.pairs);
  const { interval, start, span } = edges;
  const which =
    interval === 1 ? 'every edge' : interval >= sides ? `edge ${start}` : `every ${ordinal(interval)} edge`;
  return `${which}, span ${span}`;
}

function ordinal(number: number): string {
  if (number === 2) return 'other';
  return `${number}${number === 3 ? 'rd' : 'th'}`;
}

export function offsetsSummary(templates: readonly CustomTemplate[]): string {
  const [start, end] = [
    shared(templates, ({ startOffset }) => startOffset),
    shared(templates, ({ endOffset }) => endOffset),
  ];
  if (start === null || end === null) return MIXED;
  return start === 0 && end === 0 ? 'none' : `${short(start)} and ${short(end)}`;
}

const short = (offset: number): string => String(Number(offset.toFixed(2)));
