# Exact positions

Tiles lie at exact places. A corner is not stored as two decimals but as a few whole numbers, and two corners are in the same place if their numbers are the same. So nothing is rounded, and no tolerance says what is close enough.

**Why it is like this:** in the app from 2017, large tilings stopped fitting together. The reason was hardly the drift of decimals, which was 0.04 px with 2,240 tiles. It was sizes that people had typed. With 1.62 instead of φ, 68 of 934 joins were missed at eight times the size. So a tile has to know that its side is φ, and more digits or a larger tolerance wouldn't help.

This page is about the idea. `file-format.md` says how the numbers are written in a file, and the code is in `src/core/exact`, `src/core/recognize` and `src/core/commands/exactGroups.ts`.

## Angles and lengths

An **angle** is a fraction of 180°. The angle 360°/7 is 2/7 of 180°, so 2 and 7 are stored, and never 51.428571.

A **length** is made of whole numbers and cosines of such fractions. The unit is the edge of a regular tile, which is 50 px. That covers all that tiles normally need, because the shortest diagonal of a regular polygon with n sides of length 1 is exactly 2 cos(180°/n):

| Number | Where it comes from | Stored as |
|---|---|---|
| √2 | Diagonal of a square | 2 cos(180°/4) |
| φ | Diagonal of a pentagon | 2 cos(180°/5) |
| √3 | Short diagonal of a hexagon | 2 cos(180°/6) |
| √5 | 2φ − 1 | −1 + 2 · 2 cos(180°/5) |
| 1.5 | | 3 / 2 |

One length can be written in several ways, so compare two of them with `lengthVector` and not field by field. Some numbers have no such form, for example the cube root of 2, or an angle of 26.565°. A tile that needs one can't be exact.

## Places

In a design of dodecagons, every side points in one of 12 directions, 30° apart. Every corner can be reached from the first one by steps of length 1 in these directions. Four numbers are enough to say how many, because the other directions follow from four of them: a step at 120° is a step at 60° minus a step at 0°. Everything is reduced to the same four, so a place can be written in only one way.

Mathematicians call this a **cyclotomic ring**: all sums of whole multiples of the powers of ζ, which is a turn by 180°/Q. Q depends on the tiles of the group, and with it how many numbers a place has: 2 for squares, 4 for dodecagons, and 8 for Festival, with octagons and dodecagons. If lengths have a denominator, places count in parts of an edge. A group that would need more than 96 numbers isn't exact.

What this changes:

- **Turning** a tile only moves whole numbers around. A group can be copied and turned as often as you like.
- **Two edges are joined** if each one starts where the other ends. So the joins of an exact group are in no list.
- **Finding what is at a place** is a look-up and not a search.
- **A filler is as exact as the tiles around it.** Its angles are what they leave of a full turn, and its sides are edges that are there. So it needs no larger ring.

## Exact and measured groups

A group is exact as a whole or not at all. If one tile has no exact shape, or tiles only nearly fit, the whole group is **measured**: its tiles have decimals and it lists its joins. Everything works for both kinds, but that tiles would overlap is only noticed between exact groups. `DesignIndex` hides the difference, so code that isn't about exactness never has to ask which one it is.

Joining two exact groups gives an exact one if the edges have exactly the same length, and the ring of both isn't too large. Breaking a measured group can give exact halves again.

Two things always stay in decimals. Where a group lies on the canvas is up to people's hands. And **motifs aren't exact,** so strands, crossings, strips and crops are worked out from exact corners in floating point. All copies of a tile get their strands from the same calculation, so they always match.

## Files with rounded sizes

Files of the old app only have rounded decimals. `src/core/recognize` finds out once, when such a file is opened, which simple angles and lengths were meant. They count only if every outline closes with them, all tiles fit together in whole numbers, no corner moves visibly, and strips run through the same strands. Otherwise the group stays measured and opens anyway. Closeness alone never decides: a tile whose size only happens to be near a simple number has to keep it.

Nothing is corrected silently. If edges only miss each other because of rounded sizes, the app offers to join them. If someone types 1.618 for a new tile, the app offers φ and says why.

## When you change something here

- **Commands keep exact groups exact,** with `exactSingle`, `mergeExactly` and `exactIfPossible`. `measuredGroup` in `commands/changeGroup.ts` is easier to use and gives the same picture, so no test may complain. But once a group is measured, so is everything that is joined to it later.
- **Exact sizes make things meet exactly.** A strand often ends exactly where another one starts, or a slit is exactly on a crease. With typed decimals, the same places are about 0.001 px apart. Decide such a tie by a rule, never by the last digit of a calculation. `bentAtEdge.test.ts` draws the same tiling with exact and with typed sizes, and both have to give the same strips.
- **The designs in `tests/corpus` can't tell whether recognizing got better.** None of them has sizes with only two decimals, so a wider limit looks harmless there. `recognizeShape.test.ts` and `recognizeGroup.test.ts` look at both sides: how many rounded tiles are found, and how many tiles with sizes of their own are changed by mistake.
