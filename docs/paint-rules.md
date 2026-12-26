# Paint rules

Which color a strip has after a painted design was edited.

Painting is a plan for real paper: all strips of one color go into one cutting template, and a strip is one piece of paper. It normally comes last, after tiles, motifs and assembling. These rules are for the rare case that someone goes back. So they are simple, and they don't guess what was meant. Whoever wants something else paints again.

## The rules

1. **One strip, one color,** or none, from end to end.
2. **Joining:** the new strip gets the color that is on most of its length. Unpainted parts don't count. In a tie, which is a difference of less than 0.05 px, the color higher in the list wins. The other color is gone.
3. **Breaking:** every piece keeps the color of the strip.
4. **A new tile** gets the colors of the strips that it is added to.
5. **A click** paints the strip that can be seen, and no other.
6. **Moving, turning and taking tiles out** changes no color. A copy is painted like its original, and deleted tiles take their paint with them.
7. **A new motif:** what counts is which edges of the tile a strand connects, not how it gets there. A strand that connects the same two edges as one before keeps its color. If there are several, those whose ends are nearest belong together. Every other strand is new and unpainted. The same goes for an inferred tile whenever its neighbors change, by a new motif, a join, a link or a break, although nobody touched the tile itself.
8. **A crop cuts strips like scissors.** Each visible piece is a strip of its own. What is hidden keeps its color and can't be painted. When the crop changes or comes off, only what could be seen before counts for the new pieces. Hidden paint counts only if none of that was painted. An edit can also move the place where a crop cuts a strand a little. Then the end of the neighbor's paint, less than a tenth of either piece, doesn't count.

A motif that is taken off a tile can also join strips: strands of a neighbor that end at the same place of the empty edge go on in each other. Rule 2 decides then.

## What was weighed

- **Each strand remembers its own paint, and a strip shows the color on most of its length.** Then colors come back that nobody can see in the design, and tiles that were shown in red turn gray when the painted one is taken away.
- **Colors are settled when strips are shown.** Then the result depends on whether somebody has looked in between.

The rules above have a price, and this is no bug: when several pieces are joined one after the other, the order can matter, because the winner gets longer. 4 red and 3 blue, then 2 blue, is red. 3 and 2 blue, then 4 red, is blue. So a round design can come out uneven. And a motif that is changed and changed back by hand can lose colors. Undo brings them back.

## In the code

A design has only the paint that can be seen, plus what a crop hides. Nothing else is remembered, so what is on the screen is the whole truth, and undo is the only way back to a color that lost.

- `executeAll` in `src/core/commands/execute.ts` ends every edit with `settleColors` in `src/core/trace/settleColors.ts`, and `openDesign` does the same with a file. So no command has to know the rules: `copyGroup` copies paint, and `executeAll` passes it on with `moveColors`, which compares what each painted tile had before the edit with what it has after it.
- `recolorStrips` in `src/core/trace/recolor.ts` finds the color of each strip, which is rule 2.
- With a crop, `withHiddenApart` puts what is hidden into groups of its own before an edit, so that rule 8 can tell afterwards what could be seen.
- A look without the crop must not cost paint. So `switchCrops` in `src/editor/actions/crop.ts` goes back with undo if nothing else has changed.

`tests/unit/paintRules.test.ts` has a test for each rule, and `paintProperties.test.ts` edits real designs at random.
