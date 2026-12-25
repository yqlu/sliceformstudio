import { type ColorGroupId, colorGroupId } from '../brand.ts';
import { cropRegion } from '../crop/crop.ts';
import type { ColorGroup, Design, PaintedStrand, StrandPart } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import { PAINTED } from '../tolerances.ts';
import { byStrand, type ColoredStrips, hiddenColors, namedStrips, recolorStrips } from './recolor.ts';
import type { TracedGroup } from './strip.ts';
import { traceDesign } from './traceDesign.ts';

/** The groups of what a crop hides, with the ids of the colors that they are parts of. */
type HiddenGroups = ReadonlyMap<ColorGroupId, ColorGroupId>;

export interface PaintApart {
  readonly design: Design;
  readonly hidden: HiddenGroups;
}

const NOTHING_HIDDEN: HiddenGroups = new Map();

/**
 * Puts the paint that a crop hides into groups of its own. An edit then carries both along, and `settleColors` can tell them
 * apart after it, when the crop can be another one.
 */
export function withHiddenApart(design: Design): PaintApart {
  const nothing = { design, hidden: NOTHING_HIDDEN };
  if (design.colors.length === 0 || !cropRegion(indexDesign(design))) return nothing;
  const traced = tryToTrace(design);
  if (!traced) return nothing;
  const isHidden = new Set(
    hiddenColors(design.colors, traced).flatMap((color): readonly unknown[] => color.strips),
  );
  const hidden = new Map<ColorGroupId, ColorGroupId>();
  const colors = design.colors.flatMap((color): readonly ColorGroup[] => {
    const id = colorGroupId(`hidden ${color.id}`);
    hidden.set(id, color.id);
    const parts = [
      { ...color, strips: color.strips.filter((strip) => !isHidden.has(strip)) },
      { ...color, id, strips: color.strips.filter((strip) => isHidden.has(strip)) },
    ];
    return parts.filter(({ strips }) => strips.length > 0);
  });
  return { design: { ...design, colors }, hidden };
}

/**
 * Gives each strip that can be seen one color, and forgets any other color on it. `docs/paint-rules.md` has the rules.
 *
 * Paint that was `hidden` before the edit counts only for strips that have no other. What is hidden now keeps its color.
 */
export function settleColors(design: Design, hidden: HiddenGroups = NOTHING_HIDDEN): Design {
  if (design.colors.length === 0) return design;
  const traced = tryToTrace(design);
  if (!traced) return { ...design, colors: inOwnColors(design.colors, design.colors, hidden) };
  const seen = recolorStrips(
    design.colors.filter(({ id }) => !hidden.has(id)),
    traced,
  );
  const revealed =
    hidden.size === 0
      ? []
      : recolorStrips(
          design.colors.filter(({ id }) => hidden.has(id)),
          traced,
        ).map(withoutThoseIn(seen));
  const rests = cropRegion(indexDesign(design)) ? hiddenParts(design.colors, traced) : [];

  const painted = [...[...seen, ...revealed].map(({ color }) => color), ...rests];
  const asStored = storedStrips(design.colors);
  const colors = inOwnColors(design.colors, painted, hidden).map((color) => ({
    ...color,
    strips: color.strips.map(asStored),
  }));
  return sameData(colors, design.colors) ? design : { ...design, colors };
}

/**
 * null if that isn't possible. Colors then stay as they are, so that a mistake in tracing doesn't keep a painted design from being
 * opened and edited. Strip view says what is wrong.
 */
function tryToTrace(design: Design): readonly TracedGroup[] | null {
  try {
    return traceDesign(design);
  } catch {
    return null;
  }
}

/** Puts strips into the colors that they belong to, in the order of the list. Colors without any go away. */
function inOwnColors(
  list: readonly ColorGroup[],
  painted: readonly ColorGroup[],
  hidden: HiddenGroups,
): readonly ColorGroup[] {
  const ownId = (id: ColorGroupId) => hidden.get(id) ?? id;
  // First without strips, so that the list keeps its order.
  const colors = new Map(
    list.map((color): [ColorGroupId, ColorGroup] => {
      const id = ownId(color.id);
      return [id, { ...color, id, strips: [] }];
    }),
  );
  for (const { id, strips } of painted) {
    const color = colors.get(ownId(id));
    if (color) colors.set(color.id, { ...color, strips: [...color.strips, ...strips] });
  }
  return [...colors.values()].filter(({ strips }) => strips.length > 0);
}

function withoutThoseIn(others: readonly ColoredStrips[]): (one: ColoredStrips) => ColoredStrips {
  const taken = new Set(
    others.flatMap(({ strips }) => strips.map(({ group, strip }) => `${group}/${strip}`)),
  );
  return ({ color, strips }) => {
    const isFree = strips.map(({ group, strip }) => !taken.has(`${group}/${strip}`));
    return {
      color: { ...color, strips: color.strips.filter((_, i) => isFree[i]) },
      strips: strips.filter((_, i) => isFree[i]),
    };
  };
}

type PaintedStrip = readonly PaintedStrand[];

/** What the strips that can be seen leave of each painted one. */
function hiddenParts(colors: readonly ColorGroup[], traced: readonly TracedGroup[]): readonly ColorGroup[] {
  const shown = traced.flatMap(namedStrips).flatMap(({ strands }) => strands);
  const shownOn = byStrand(shown.map((strand) => ({ strand, of: strand })));
  const rest = (painted: PaintedStrand): readonly PaintedStrand[] => {
    const seen = shownOn(painted).map(({ of: { part = WHOLE } }) => part);
    if (seen.length === 0) return [painted];
    const { tile, strand, part = WHOLE } = painted;
    return without(part, seen).map((left) => ({ tile, strand, part: left }));
  };
  return colors.map((color) => ({
    ...color,
    strips: color.strips.map((strip) => strip.flatMap(rest)).filter((strip) => strip.length > 0),
  }));
}

const WHOLE: StrandPart = [0, 1];

function without([start, end]: StrandPart, taken: readonly StrandPart[]): readonly StrandPart[] {
  const left: StrandPart[] = [];
  let from = start;
  for (const [a, b] of [...taken.toSorted((one, other) => one[0] - other[0]), [end, end] as const]) {
    const to = Math.min(a, end);
    if (to - from > PAINTED.touching) left.push([from, to]);
    from = Math.max(from, b);
  }
  return left;
}

/** Strips can start at another strand each time they are traced. Those that are the same stay as they were written down. */
function storedStrips(colors: readonly ColorGroup[]): (strip: PaintedStrip) => PaintedStrip {
  const known = new Map(colors.flatMap(({ strips }) => strips.map((strip) => [nameOf(strip), strip])));
  return (strip) => known.get(nameOf(strip)) ?? strip;
}

const nameOf = (strip: PaintedStrip): string =>
  strip
    .map(({ tile, strand, part }) => `${tile}/${strand}/${part ?? ''}`)
    .sort()
    .join(' ');
