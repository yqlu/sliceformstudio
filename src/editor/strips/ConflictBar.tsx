import { TriangleAlert } from 'lucide-react';
import { type MouseEvent, useState } from 'react';
import { EDGE_UNIT } from '../../core/geometry/numeric.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { allConflicts } from '../tracing/conflicts.ts';
import type { StripView } from '../tracing/stripView.ts';
import { announce } from '../ui/announcements.tsx';
import { Button } from '../ui/button.tsx';

/** px on the canvas on each side of a place that is shown. The tiles there are enough to see which strips meet. */
const AROUND = 3 * EDGE_UNIT;

/** Says that the paper can't be put together everywhere, and brings one such place after the other into view. */
export function ConflictBar({ view }: { readonly view: StripView }) {
  const [next, setNext] = useState(0);
  const places = allConflicts(view);
  const count = places.length;
  const number = next % count;
  const place = places[number];
  if (!place) return null;
  const show = ({ currentTarget }: MouseEvent) => {
    const { x, y } = place;
    const around = { left: x - AROUND, right: x + AROUND, top: y - AROUND, bottom: y + AROUND };
    const bars = currentTarget.closest('[data-canvas-bars]');
    currentViewport()?.fitTo(around, bars?.clientHeight);
    announce(`Place ${number + 1} of ${count}`);
    setNext(number + 1);
  };
  return (
    <div className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-control border border-line bg-popup pl-3 column:mx-auto">
      <TriangleAlert className="size-icon shrink-0 text-conflict" aria-hidden />
      <p className="min-w-0 py-1">
        At {count} {count === 1 ? 'place' : 'places'}, two strips are on the same level and can’t be put
        together.
      </p>
      <Button look="quiet" aria-label={count === 1 ? 'Show the place' : 'Show the next place'} onClick={show}>
        Show
      </Button>
    </div>
  );
}
