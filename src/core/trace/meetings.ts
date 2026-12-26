import { defined } from '../brand.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { cross, distance, dot, subtract } from '../geometry/vector.ts';
import { SAME } from '../tolerances.ts';
import type { Mark } from './wavefront.ts';

type At = Point<'group'>;

interface Segment {
  readonly from: Mark;
  readonly to: Mark;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** Places between its ends, and how far along they are. */
  readonly on: Map<Mark, number>;
}

/** What is as close as rounding can make it is in one place, and the same object for all lines. */
export class Places {
  readonly #cells = new Map<string, Mark[]>();

  at(at: At): Mark {
    const [column, row] = [Math.floor(at.x / SAME.place), Math.floor(at.y / SAME.place)];
    for (const x of [column - 1, column, column + 1]) {
      for (const y of [row - 1, row, row + 1]) {
        const known = this.#cells.get(`${x} ${y}`)?.find((place) => distance(place, at) <= SAME.place);
        if (known) return known;
      }
    }
    const place = { x: at.x, y: at.y, width: 0 };
    const cell = this.#cells.get(`${column} ${row}`);
    if (cell) cell.push(place);
    else this.#cells.set(`${column} ${row}`, [place]);
    return place;
  }

  /** No place comes twice in a row. */
  along(line: readonly At[]): readonly Mark[] {
    const marks = line.map((at) => this.at(at));
    return marks.filter((place, i) => place !== marks[i - 1]);
  }

  /** Leads lines through all places where they cross, touch or lie on each other. */
  throughMeetings(lines: readonly (readonly Mark[])[]): readonly (readonly Mark[])[] {
    const segments = lines.map(segmentsOf);
    findMeetings(segments.flat(), this);
    return lines.map((line, i): readonly Mark[] => [
      ...line.slice(0, 1),
      ...defined(segments[i], 'segments').flatMap(({ to, on }) => [
        ...[...on].sort(([, a], [, b]) => a - b).map(([place]) => place),
        to,
      ]),
    ]);
  }
}

const segmentsOf = (line: readonly Mark[]): readonly Segment[] =>
  line.slice(1).map((to, i) => {
    const from = defined(line[i], 'place');
    return {
      from,
      to,
      left: Math.min(from.x, to.x) - SAME.place,
      right: Math.max(from.x, to.x) + SAME.place,
      top: Math.min(from.y, to.y) - SAME.place,
      bottom: Math.max(from.y, to.y) + SAME.place,
      on: new Map(),
    };
  });

function findMeetings(segments: readonly Segment[], places: Places): void {
  const fromLeft = segments.toSorted((a, b) => a.left - b.left);
  fromLeft.forEach((one, i) => {
    for (let k = i + 1; k < fromLeft.length; k += 1) {
      const other = fromLeft[k];
      if (!other || other.left > one.right) break;
      if (other.top <= one.bottom && other.bottom >= one.top) meet(one, other, places);
    }
  });
}

function meet(one: Segment, other: Segment, places: Places): void {
  // An end of one that is on the other one or right at its end is where they meet, and the only place.
  const ends = [
    touches(one, other.from),
    touches(one, other.to),
    touches(other, one.from),
    touches(other, one.to),
  ];
  if (ends.some((isThere) => isThere)) return;
  const meeting = intersect<'group'>([one.from, one.to], [other.from, other.to]);
  if (!meeting || meeting.t <= 0 || meeting.t >= 1 || meeting.u <= 0 || meeting.u >= 1) return;
  const place = places.at(meeting.point);
  one.on.set(place, meeting.t);
  other.on.set(place, meeting.u);
}

/** Whether a segment leads through a place. If it is between its ends, the segment remembers it. */
function touches({ from, to, on }: Segment, place: Mark): boolean {
  if (place === from || place === to) return true;
  const [way, there] = [subtract(to, from), subtract(place, from)];
  const long = dot(way, way);
  const along = dot(there, way) / long;
  if (along <= 0 || along >= 1 || Math.abs(cross(way, there)) > SAME.place * Math.sqrt(long)) return false;
  on.set(place, along);
  return true;
}
