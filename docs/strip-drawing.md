# How strips are drawn

Tracing finds the middle lines of the strips, and which strip is on top at each crossing. This page is about the next step: the outline of each visible piece, for a given strip width. As long as strips meet only at their crossings, that is easy. Each piece is its middle line made wider, minus what passes over its ends.

Strips can also be so wide that they run into each other between crossings. Two principles say what happens then.

## The two principles

1. **Strips get wider until they meet. Where they have met, neither goes any further.** In a gap between strips, the white area gets smaller from all sides at the same speed. What has closed keeps its borders for good.
2. **Over a crossing, the border of the upper strip runs straight from the corner of one gap to the corner of the next gap on the same side.** If the strip bends there, the border bends as well. It never cuts into a third strip.

Each point of a gap belongs to the strip around it that gets there first. The second principle then moves the borders at crossings, where one of two strips is on top.

## What follows

- As long as nothing has met, strips look as if each was drawn alone.
- A strip only shows in gaps that it borders, and over the strips that it crosses.
- There is no hole in a gap that has closed, and no place that two strips share.
- The drawing changes smoothly with the width. It doesn't depend on the widths before, or on the order of the strips.
- Next to a gap that closed early, a strip looks narrower than elsewhere. Its borders over the next crossings are slightly slanted, because its two sides stopped at different widths. This is the price for the first principle.

## Closing width

The **closing width of a gap** is the strip width, as on the slider, at which nothing white is left of it. The **closing width of a design** is the smallest one of all its gaps. `closingWidths` in `outline.ts` gives them all.

Strips can meet in a narrow part of a gap long before all of it has closed. In Festival, that happens from 1.8 px on, while the first gap closes at 12.6 px. So the closing width isn't where the first principle begins to matter.

## Where the code is

All of it is in `src/core/trace`.

| File | What it does |
| --- | --- |
| `faces.ts` | Finds the gaps between middle lines, and the area around the design. Each has a ring of strip sides. |
| `wavefront.ts` | Principle 1: lets the borders of one gap move inwards, and remembers where and at which width they have stopped. |
| `faceOutline.ts` | Principle 2: finds the corners, draws the borders over crossings, and puts each piece together. |
| `pieceOutline.ts` | Draws one piece alone, for the cases below. |
| `outline.ts` | Uses these for a design. Everything that doesn't depend on the width is kept while the slider moves. |

Half a strip is 0.1 px wider than the settings say, so that strips touch those that they pass under. `closingWidths` takes that into account.

## What isn't covered

- **Loose ends.** At the rim, the end of a strip sticks out into the open. It keeps growing over the strip below, and doesn't stop with it. Above 19 px, a corner of such an end can appear or go at once in a few designs.
- **Paper on paper.** Strips of tiles that overlap, or ends that stick out at the rim, can lie across each other without a crossing. The later strip is on top.
- **Pieces drawn alone.** A piece is drawn in its full width if nothing sensible can be said about the gaps beside it: where it jumps at a non-planar join, where more than two strips cross in one place, and where two strips leave a crossing in the same direction, to about a degree, and so lie on each other. Those that pass under it end at its full width.
- **Touching bends.** Where the bends of two strips touch without crossing, the later strip is on top.

`tests/unit/traceClosedGaps.test.ts` checks the principles as properties, up to a width of 30 px. The recordings of the legacy app are compared with pieces drawn alone, because that is how it draws them.
