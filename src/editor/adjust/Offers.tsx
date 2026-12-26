import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Design } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { SegmentRef } from '../../core/optimize/constraint.ts';
import {
  FOR_ONE_LINE,
  FOR_TWO_LINES,
  type Lines,
  type Offer,
  offerFor,
  TARGET_RANGES,
} from '../../core/optimize/offers.ts';
import { isMet, lineIn, type PickedLine, pickedIn } from '../../core/optimize/relation.ts';
import { addRelation } from '../adjusting/list.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { linePickOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { amount, RELATION_NAMES, WHY_NOT } from '../text/relations.ts';
import { targetFieldId } from './RelationRow.tsx';

const POSSIBLE = 'button[aria-disabled=false]';

interface OffersProps {
  readonly design: Design;
  readonly index: DesignIndex;
  readonly picked: readonly PickedLine[];
}

/** What the picked lines can have in common. A click puts it in the list, and nothing moves yet. */
export function Offers({ design, index, picked }: OffersProps) {
  const [hasRare, setHasRare] = useState(false);
  const isPair = picked.length > 1;
  const list = useRef<HTMLUListElement>(null);
  const isByKeyboard = useEditor((state) => linePickOf(state).at !== null);
  useEffect(() => {
    // After the second line, there is nothing else to do on the canvas.
    if (isByKeyboard && isPair) list.current?.querySelector<HTMLElement>(POSSIBLE)?.focus();
    else list.current?.scrollIntoView({ block: 'nearest' });
  }, [isByKeyboard, isPair]);
  // Each picked line with its place in the design as it is now, so that the relation remembers the right motif.
  const lines = picked.flatMap((line) => {
    const segment = lineIn(index, line);
    return (segment && pickedIn(index, segment)) ?? [];
  });
  const [first, second] = lines.map(({ segment }) => segment);
  if (!first) return null;
  const segments: Lines<SegmentRef> = second ? [first, second] : [first];
  const offers = (second ? FOR_TWO_LINES : FOR_ONE_LINE)
    .filter(({ isRare }) => hasRare || !isRare)
    .map(({ kind }) => offerFor(design, kind, segments));
  return (
    <div className="border-line border-t py-1">
      <ul ref={list} className="grid grid-cols-2 column:grid-cols-1">
        {offers.map((offer) => (
          <li key={offer.kind}>
            <OfferButton offer={offer} lines={lines} />
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-expanded={hasRare}
        onClick={() => setHasRare(!hasRare)}
        className="flex min-h-control w-full items-center gap-1.5 px-3 text-left -outline-offset-2 transition-colors hover:bg-hover"
      >
        <ChevronRight
          className={`size-icon shrink-0 text-ink-muted ${hasRare ? 'rotate-90' : ''}`}
          aria-hidden
        />
        More
      </button>
    </div>
  );
}

function OfferButton({ offer, lines }: { readonly offer: Offer; readonly lines: readonly PickedLine[] }) {
  const isPossible = 'wish' in offer;
  const add = () => {
    if (!isPossible) return;
    const id = addRelation(editorStore, offer.wish, lines);
    // The next pair of lines comes from there, unless there is a number to type first.
    if (!('target' in offer.wish)) currentViewport()?.focus();
    else requestAnimationFrame(() => document.getElementById(targetFieldId(id))?.focus());
  };
  return (
    <button
      type="button"
      aria-disabled={!isPossible}
      onClick={add}
      className="flex min-h-control w-full flex-col justify-center px-3 py-1.5 text-left -outline-offset-2 transition-colors hover:not-aria-disabled:bg-hover active:not-aria-disabled:bg-pressed aria-disabled:text-ink-disabled"
    >
      <span className="font-medium">
        {RELATION_NAMES[offer.kind]}
        {offer.kind in TARGET_RANGES && ' …'}
      </span>
      <span className={isPossible ? 'text-ink-muted' : undefined}>{valueText(offer)}</span>
    </button>
  );
}

function valueText(offer: Offer): string {
  if ('whyNot' in offer) return WHY_NOT[offer.whyNot];
  const { kind, value, wish } = offer;
  if ('target' in wish || 'original' in wish) return `${amount(kind, value)} now`;
  return isMet(kind, value) ? 'Already so' : `${amount(kind, value)} off`;
}
