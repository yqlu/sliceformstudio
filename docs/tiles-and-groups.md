# Tiles and groups

How tiles are selected, joined and taken apart. These rules were agreed on with the owner of the project, so changing one is a decision of its own. What exactly happens in a case is in the names of the tests: `overlapJoins.spec.ts`, `gaps.spec.ts`, `selectedTiles.spec.ts` and `seams.spec.ts` in `tests/e2e`, and `gaps.test.ts`, `seam.test.ts`, `crops.test.ts` and `links.test.ts` in `tests/unit`.

## Joining

- The group of the edge that was picked first goes to the other one. With "Join edges without moving tiles", nothing moves, and the edges are only linked.
- Two edges can be joined if they are equally long and no tile of one group would then overlap a tile of the other. Only such edges are marked, and a click on another one says why it can't be joined. What overlaps already doesn't matter.
- In measured groups, only the length counts. Rounding errors add up to several px there, and nobody could tell them from an overlap.
- "Let tiles overlap" is for tilings that wind around more than once. Linking two edges never asks, because where linked tiles lie means nothing.
- The design changes at once, and only the drawing takes a moment to follow. So another press, undo or any other change ends the motion, and nobody ever waits for it.
- What was broken off moves a little away, to show what is no longer joined. That goes for a piece from the middle of a tiling too, although it then lies on its neighbors.

## Filling gaps

1. A **gap** is an area that the tiles of one group enclose completely, so that one tile can be joined to all edges around it. Several groups never enclose one together, because where they lie is a matter of the hand.
2. A click selects a gap and adds nothing yet. The bar at the bottom fills it, or all gaps of the group with the same shape. A mirrored one has another shape, because a tile can't be flipped.
3. If the palette has a tile of that shape, that one is used. Otherwise a new one comes to the palette, without a motif.

## A tile and its group

1. A click on a tile selects it along with its group. So the bar at the bottom has a part for each of them, and every button is in the part that it is about.
2. **Shift and a click** select one more tile of the group, or let go of one. Fingers have "Select several" for that. Meanwhile, a click is only about tiles, also at their edges and corners.
3. All selected tiles are in one group. Otherwise every button for the group would be about several.
4. **"Detach"** takes the selected tiles off along the border around them. So tiles that touch come off in one piece, and others one by one.

## Taking tiles apart

**Edges say where to cut, and tiles say what comes off.** For tiles, that is all: select them and detach them. The rest is about edges.

1. If there is only one way to take two tiles apart, a click on the edge between them does it. So it is for two tiles that were just joined, and for a link.
2. A click on any other joined edge selects it, and suggests a **seam** through it. Then other edges of the group can be picked, or let go of.
3. **A click on the last edge that a seam still needs breaks it,** because then there is nothing left to choose either. Nothing else breaks without the button.
4. **A seam can also be a loop.** Whether it closes by itself is a guess. So whenever both are possible, the bar has a button for the other one, and what someone has chosen there holds.
5. **Solid is what someone picked, and dashed is what the app suggests.** While the pointer is on an edge, all of this looks as it will after a click.
6. The button splits the group at all red edges, in one undo step. The largest part keeps its place in the order, and the smallest one comes to the front, or the one that was detached.

## Links

- A link only says that two edges are one edge on paper. So compare places and angles at the edge, as tracing does, and never on the canvas.
- Strips, over and under, paint, inferred tiles and copies go on over links. Moving, turning, breaking and cropping are about one group. A link is no part of a seam, and stays when a group is split.
- Within a group, a crop that is on and links exclude each other.

## Crops

- A crop is made for the tiles that are there. So joining tiles and taking them apart turn it off, whichever way somebody does it, and a message says so.
- It stays in its place in every part, and the switch turns it on again. If two groups have different ones, that of the larger group is left.
