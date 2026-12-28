import { defined } from '../brand.ts';
import { apply, type Point, point } from '../geometry/space.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { SAME_NODE } from '../tolerances.ts';
import { Crossings, type Stop } from '../trace/crossings.ts';
import { nonPlanarTest } from '../trace/nonPlanar.ts';
import { tracedTiles } from '../trace/outline.ts';
import { pathOf } from '../trace/path.ts';
import type { StripRef } from '../trace/recolor.ts';
import { extendSections, type StripPoint, sectionsOfPath } from '../trace/sections.ts';
import type { TracedGroup } from '../trace/strip.ts';

/** px of the design, as on the canvas: y goes down. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

/** Where another strip crosses. The one that goes over is cut from below, the other one from above. */
export interface Cut {
  readonly over: boolean;
  /** Which way the other strip runs there: one direction, or two if it bends right there. 1 long. */
  readonly across: readonly Place[];
}

export interface Node extends Place {
  readonly cut: Cut | null;
  /** There is no paper between the node before and this one: they are at linked edges that are apart on the canvas. */
  readonly jumps: boolean;
}

/** One piece of paper, seen from above. A closed one doesn't repeat its first node. */
export interface PaperStrip {
  readonly nodes: readonly Node[];
  readonly closed: boolean;
  /** Which ends reach beyond their last crossing, as far as the settings say */
  readonly tips: { readonly start: boolean; readonly end: boolean };
  readonly ref: StripRef;
}

/** How high the paper is, in px of the design, if it is cut with these settings. */
export const paperHeight = ({
  stripHeight,
  widthFactor,
}: Pick<StripSettings, 'stripHeight' | 'widthFactor'>): number => stripHeight / widthFactor;

interface Draft extends Place {
  readonly stop: Stop | undefined;
  readonly jumps: boolean;
}

/** The strips of a design as pieces of paper: where they bend, and where they are cut from which side. */
export function paperOf(design: Design, traced: readonly TracedGroup[]): readonly PaperStrip[] {
  const index = indexDesign(design);
  const toCanvas = new Map(design.groups.map((group) => [group.id, group.toCanvas]));
  const isNonPlanar = nonPlanarTest(index);
  const isJump = (one: StripPoint | undefined, other: StripPoint | undefined) =>
    one?.kind === 'end' && one.leaves && isNonPlanar(one) && other !== undefined && isNonPlanar(other);
  return traced.flatMap((group): readonly PaperStrip[] => {
    const tiles = tracedTiles(index, group);
    const onCanvas = (at: Point<'group'>): Place => apply(defined(toCanvas.get(group.group), 'group'), at);
    const own = group.strips.map((strip) => {
      const path = pathOf(strip, tiles);
      return { strip, path, sections: sectionsOfPath(path) };
    });
    const crossings = new Crossings(index, tiles, own);
    // Both strips have to have the very same place where they cross at an edge between tiles.
    const middleOf = (stop: Stop): Place => {
      const points = [stop, ...crossings.across(stop)].flatMap(({ points: ofStop }) =>
        ofStop.map(({ at }) => at),
      );
      return onCanvas(
        point(
          points.reduce((sum, { x }) => sum + x, 0) / points.length,
          points.reduce((sum, { y }) => sum + y, 0) / points.length,
        ),
      );
    };
    const drafts = own.map(({ strip, sections }) => {
      const all = extendSections(sections, strip.extended, design.settings.extension);
      const points = all.flat();
      const nodes: Draft[] = [];
      points.forEach((point, i) => {
        const jumps = isJump(points[i - 1], point);
        // Those that cross at a linked edge are in two places. There is no slit in either of them.
        const found = isNonPlanar(point) ? undefined : crossings.at(point);
        const stop = found && crossings.across(found).length > 0 ? found : undefined;
        const place = stop ? middleOf(stop) : onCanvas(point.at);
        const last = nodes.at(-1);
        if (!last || jumps || Math.hypot(place.x - last.x, place.y - last.y) > SAME_NODE)
          nodes.push({ ...place, stop, jumps });
        else if (stop && !last.stop) nodes[nodes.length - 1] = { ...place, stop, jumps: last.jumps };
      });
      const [first, last] = [nodes[0], nodes.at(-1)];
      if (strip.closed && first && last) {
        // It comes back to where it began, so that place is there twice.
        if (isJump(points.at(-1), points[0])) nodes[0] = { ...first, jumps: true };
        else if (nodes.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) <= SAME_NODE) {
          nodes.pop();
          if (!first.stop && last.stop) nodes[0] = last;
        }
        const start = nodes.findIndex(({ jumps }) => jumps);
        // Laid flat, a loop with jumps has ends.
        if (start >= 0) {
          const [begin, ...rest] = [...nodes.slice(start), ...nodes.slice(0, start)];
          return { strip, closed: false, nodes: begin ? [{ ...begin, jumps: false }, ...rest] : [] };
        }
      }
      return { strip, closed: strip.closed, nodes };
    });
    const directions = new Map<Stop, readonly Place[]>();
    for (const { closed, nodes } of drafts) {
      nodes.forEach((node, i) => {
        if (!node.stop) return;
        const [before, after] = [
          nodes[i - 1] ?? (closed ? nodes.at(-1) : undefined),
          nodes[i + 1] ?? (closed ? nodes[0] : undefined),
        ];
        const beside = [node.jumps ? undefined : before, after?.jumps ? undefined : after];
        directions.set(
          node.stop,
          beside.flatMap((other) => {
            if (!other) return [];
            const length = Math.hypot(other.x - node.x, other.y - node.y);
            return length > 0 ? [{ x: (other.x - node.x) / length, y: (other.y - node.y) / length }] : [];
          }),
        );
      });
    }
    return drafts.map(({ strip, closed, nodes }) => ({
      closed,
      tips: strip.closed ? { start: false, end: false } : strip.extended,
      ref: { group: group.group, strip: strip.index },
      nodes: nodes.map(({ x, y, stop, jumps }): Node => {
        if (!stop) return { x, y, jumps, cut: null };
        const others = crossings.across(stop);
        const goesOver = (one: Stop) =>
          defined(group.strips[one.strip], 'strip').startsOver === (one.position % 2 === 0);
        const over = goesOver(stop);
        return {
          x,
          y,
          jumps,
          cut: {
            over,
            across: others.flatMap((other) => directions.get(other) ?? []),
          },
        };
      }),
    }));
  });
}
