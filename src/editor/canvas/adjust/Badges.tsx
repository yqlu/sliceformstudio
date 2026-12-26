import type { Point } from '../../../core/geometry/space.ts';
import { alongEdge, distance, type Line } from '../../../core/geometry/vector.ts';
import { useEditor } from '../../store/editorStore.ts';

/** px on the screen. */
const RADIUS = 9;
const FROM_LINE = 17;
/** Places along a line, from its middle. */
const ALONG = [0.5, 0.35, 0.65, 0.2, 0.8] as const;

interface BadgesProps {
  readonly lines: readonly { readonly number: number; readonly line: Line<'canvas'> }[];
}

/** The number of a relation in the list, next to each of its lines. */
export function Badges({ lines }: BadgesProps) {
  const zoom = useEditor(({ view }) => view.a);
  const placed: { readonly number: number; readonly at: Point<'canvas'> }[] = [];
  for (const { number, line } of lines) {
    const places = placesBeside(line, FROM_LINE / zoom);
    const isFree = (place: Point<'canvas'>) =>
      placed.every(({ at }) => distance(at, place) > (2 * RADIUS + 2) / zoom);
    const at = places.find(isFree) ?? places[0];
    if (at) placed.push({ number, at });
  }
  return placed.map(({ number, at: { x, y } }, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a relation has up to two
    <g key={i} transform={`translate(${x} ${y}) scale(${1 / zoom})`}>
      <circle r={RADIUS} className="fill-accent stroke-2 stroke-canvas" />
      <text textAnchor="middle" y={4} className="fill-on-accent font-semibold text-small">
        {number}
      </text>
    </g>
  ));
}

/** On both sides of a line, first at its middle. */
function placesBeside(line: Line<'canvas'>, far: number): readonly Point<'canvas'>[] {
  const [from, to] = line;
  const length = distance(from, to) || 1;
  const [x, y] = [((from.y - to.y) / length) * far, ((to.x - from.x) / length) * far];
  return ALONG.flatMap((part) => {
    const at = alongEdge(line, part);
    return [
      { x: at.x + x, y: at.y + y },
      { x: at.x - x, y: at.y - y },
    ];
  });
}
