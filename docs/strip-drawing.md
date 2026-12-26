# How strips are drawn

Tracing finds the middle lines of the strips, and which strip is on top at each crossing. This page is about the next step: the outline of each visible piece, for a given strip width. As long as strips meet only at their crossings, that is easy. Each piece is its middle line made wider, minus what passes over it.

Strips can also be so wide that they run into each other between crossings. Two principles and one rule say what happens then.

Two settings lead there. **Strip width** makes gaps close. **Extension** makes the loose ends longer, up to 0.8 edges, so that they run into each other and into other strips. This was the hardest part of the app to get right, and many mistakes only showed when both were large.

**This is only about the drawing on the screen and in pictures. It never changes a cutting template.** On real paper, strips stand on their edge and have no such width.

## The two principles

1. **Strips get wider until they meet. Where they have met, neither goes any further.** This is for gaps, which are closed in by crossings on all sides. There, the white area gets smaller from all sides at the same speed. What has closed keeps its borders for good.
2. **Over a crossing, the border of the upper strip runs straight from the corner of one gap to the corner of the next gap on the same side.** If the strip bends there, the border bends as well. It never cuts into a third strip.

Each point of a gap belongs to the strip around it that gets there first. The second principle then moves the borders at crossings, where one of two strips is on top.

The **corner** of a gap is where the borders of the two strips meet that cross there. While the gap is open, it can be seen. From then on, it is the widest place on the way that the two strips share, starting at the crossing.

```
              gap       │ lower │       gap
                        │ strip │
  ──────────────────────1 ─ ─ ─ 2──────────────────────
  upper strip                                          
  ──────────────────────3 ─ ─ ─ 4──────────────────────
                        │       │
              gap       │       │       gap
```

The border of the upper strip runs from 1 to 2 and from 3 to 4. The lower strip ends at the same two lines.

## The rule for everything else

**Outside of gaps, a strip has its full width. Where two strips share a place there, one lies on top of the other.** This is so in two cases:

- **Loose ends.** That is what a strip has behind its last crossing. It has a straight end. Loose ends don't make gaps: if two of them cross, or one crosses a strip where there is no slit, that is no crossing. If a strip ends at one that has nothing but loose ends, the way there is loose as well.
- **Sides that face the open area** around the design.

At a crossing, over and under are as woven, also at the last one of a strip. So the end of the upper strip lies on the lower one, and the end of the lower one comes out from under the upper one. Next to a strip that is stopped in a gap, the border over the crossing runs from the corner of that gap to where the strip has its full width, right beside the crossing.

### Who is on top

Where strips lie on each other without crossing there, three layers decide:

1. **At the bottom:** ends that come out from under their last crossing.
2. **In the middle:** everything else.
3. **On top:** ends that are on top at their last crossing.

In the same layer, the later strip is on top. Within a strip, that is the later part.

So nothing can lie on something that lies on it. Without layers, that happened all the time: A goes under B at their crossing, C is drawn before A, and B before C. Then A lies on C, C on B, and B on A.

A layer goes from one place where the strip passes under another one to the next such place. So where it changes can't be seen.

The order of strips is the one in which they are drawn, and has no meaning. The order of the groups is the one that they have on the canvas. Groups don't change each other's strips, unless they are linked where they touch.

## What follows

- As long as nothing has met, strips look as if each was drawn alone.
- In a gap, a strip only shows if it borders that gap, crosses one of the strips around it, or has a loose end there.
- There is no hole in a gap that has closed. Two strips never share a place in it, unless one of them comes from outside.
- The drawing changes smoothly with the width. It doesn't depend on the widths before. In gaps, it doesn't depend on the order of the strips either.
- Next to a gap that closed early, a strip looks narrower than elsewhere. Its borders over the next crossings are slightly slanted, because its two sides stopped at different widths. This is the price for the first principle.

## What was tried before

Each of these looks simpler than the rules above, and each went wrong. So don't go back to one of them.

- **Every piece drawn alone, and cut by what lies on top of it.** The app from 2017 did that. Around a gap, each strip passes over the next one and the last one over the first, so no order is right for all of them. Once a gap had closed, the strips cut each other away there and opened it again.
- **Dividing a gap by lines from the point where it closed.** The gap stayed closed, but the drawing jumped from one width to the next, and a strip that was wide enough went on into the gap behind.
- **Treating loose ends like gaps, so that they meet halfway with a straight cut.** The owner of the project decided against it: one simply lies on top of the other. Which one can be arbitrary, as long as it isn't contradictory.
- **Letting the weave decide at the last crossing of a loose end, and the order of the strips everywhere else.** That is the circle of A, B and C above. With 30 px and an extension of 0.8, 1,173 pairs of ends in 78 designs lay on each other both ways round. The three layers left 58, all of them small bits next to a crossing.

## Closing width

The **closing width of a gap** is the strip width, as on the slider, at which nothing white is left of it. The **closing width of a design** is the smallest one of all its gaps. `closingWidths` in `outline.ts` gives them all. Loose ends that lie in a gap don't count.

Strips can meet in a narrow part of a gap long before all of it has closed. In Festival, that happens from 1.8 px on, while the first gap closes at 12.6 px. So the closing width isn't where the first principle begins to matter.

## Where the code is

All of it is in `src/core/trace`.

| File | What it does |
| --- | --- |
| `legs.ts` | Cuts middle lines at crossings, and tells which parts are loose ends. |
| `meetings.ts` | Finds where middle lines cross, touch or lie on each other. |
| `gaps.ts` | Finds the gaps in each plane. Each has rings of strip sides. |
| `nonPlanar.ts` | Tells where strips jump at links, and which groups lie in one plane. |
| `wavefront.ts` | Principle 1: lets the borders of one gap move inwards, and remembers where and at which width they have stopped. |
| `outliner.ts` | Principle 2 and the rule for everything else: draws the borders of each piece, and cuts out what is on top. |
| `layers.ts` | Tells in which layer each part of a strip is. |
| `bends.ts` | Finds the corners of a border where the strip bends. |
| `areas.ts` | Compares outlines, cuts them out of each other, and removes what nobody can see from them. |
| `outline.ts` | Uses these for a design. Everything that doesn't depend on the width is kept while the slider moves. |

Between gaps, a lower strip ends at the border of the upper one because both have the same corners. Where one of the four sides is open, that isn't always so. There the upper strip is cut out of the lower one with the clipping library.

Half a strip is 0.1 px wider than the settings say, so that strips touch those that they pass under. `closingWidths` takes that into account.

## Special places

- **Bends that touch.** Where a strip has a bend right on another strip and doesn't cross it, the two have met at a width of 0. In gaps, neither goes past that place.
- **More than two strips that cross in one place.** None is on top. In gaps, they stop each other there, and loose ends lie on each other in their order.
- **Tiles that overlap.** Strips can lie across each other there without a crossing. That is no corner of a gap, so what is around it is drawn like the open area.
- **Strips on the same line.** Only the last one of them shows.
- **Links.** Linked groups are traced together. Where the linked edges touch, their groups lie in one plane, and strips are drawn as if they were joined. Where they are apart, a strip jumps and has a loose end on both sides, and the groups don't change each other's strips, even if they lie on each other on the canvas.
- **Sharp bends.** On the outer side, they are cut off like the clipping library does it, at 10 times half the width of the strip.

## What isn't covered

- **Three strips that cross each other in a small triangle at the rim.** Each goes under the next one. If the strips are much wider than the triangle, each one is cut out of the next, and a white place can be left between them. That doesn't happen in any design here up to 30 px.
- **Strips that go under and come back.** The strip on top is cut out of the lower one up to its next crossing. Behind that, the layers and the order decide. With very wide strips at a sharp angle, a bit of the lower one can show there.
- **Borders over crossings with narrow gaps beside them** are straight, while the strips around them aren't. That can leave white slivers of up to 2 px².

## When you change something here

Look at widths up to 30 px and at extensions of 0, 0.3 and 0.8, and at both together, in many designs. Move the slider slowly too: nothing may jump, and what has closed may not open again. Many mistakes are too small to see: `jumpsOf` and `reachOf` in `tests/support/drawnStrips.ts` find sudden changes and spikes, and `wrongPaper` in `traceWideStrips.test.ts` finds paper that is missing or too much. Also try motif sliders at both ends, and edges that lie on each other without being joined. Good ones to start with are Festival, Lucky 7 (cropped), `starter/57` (pentagons and heptagons, where loose ends contradicted each other) and `starter/girih`.

`tests/unit/traceClosedGaps.test.ts` checks the principles as properties, `traceLooseEnds.test.ts` the rule for everything else, and `traceWideStrips.test.ts` has designs that came out wrong once, all up to a width of 30 px. The recordings of the legacy app are compared with pieces drawn alone in `tests/support/oneByOne.ts`, because that is how it draws them.
