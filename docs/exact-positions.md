# Exact positions

Tiles lie at exact places. A corner is not stored as two decimals but as a few whole numbers, and two corners are in the same place if their numbers are the same. So nothing is rounded, and no tolerance says what is close enough.

**Why it is like this:** in the app from 2017, large tilings stopped fitting together. The reason was hardly the drift of decimals, which was 0.04 px with 2,240 tiles. It was sizes that people had typed. With 1.62 instead of φ, 68 of 934 joins were missed at eight times the size. So a tile has to know that its side is φ, and more digits or a larger tolerance wouldn't help.

This page is about the idea. `file-format.md` says how the numbers are written in a file.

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

In general: (whole number + sum of whole number · 2 cos(fraction of 180°)) / whole number. One length can be written in several ways, so compare two of them with `lengthVector` and not field by field.

Some numbers have no such form, for example the cube root of 2, or an angle of 26.565°. A tile that needs one can't be exact.

## Places

In a design of dodecagons, every side points in one of 12 directions, 30° apart. Every corner can be reached from the first one by steps of length 1 in these directions. Four numbers are enough to say how many, because the other directions follow from four of them: a step at 120° is a step at 60° minus a step at 0°. Everything is reduced to the same four, so a place can be written in only one way.

Mathematicians call this a **cyclotomic ring**: all sums of whole multiples of the powers of ζ, which is a turn by 180°/Q. Q depends on the tiles of the group, and with it how many numbers a place has:

| Design | 180°/Q | Numbers for a place |
|---|---|---|
| Squares | 90° | 2 |
| Dodecagons | 30° | 4 |
| Girih II, with pentagons and decagons | 36° | 4 |
| Lucky 7, with 14-gons | 180°/7 | 6 |
| Festival, with octagons and dodecagons | 15° | 8 |

If lengths have a denominator, places count in parts of an edge. The most is 96 numbers, which is enough for angles in whole degrees. A group that would need more isn't exact.

What this changes:

- **Turning** a tile only moves whole numbers around. A group can be copied and turned as often as you like.
- **Two edges are joined** if each one starts where the other ends. So the joins of an exact group are in no list.
- **Finding what is at a place** is a look-up and not a search.
- **A filler is as exact as the tiles around it.** The bow tie in Festival has corners of 210°, which is a full turn minus a dodecagon, and of 75°, which is a full turn minus a dodecagon and an octagon. So the shape of a gap between exact tiles can be read off in whole numbers (`src/core/gap`), and a tile that fills it needs no larger ring.

## Exact and measured groups

A group is exact as a whole or not at all. If one tile has no exact shape, or tiles only nearly fit, the whole group is **measured**: its tiles have decimals and it lists its joins. Everything works for both kinds, but that tiles would overlap is only noticed between exact groups. `DesignIndex` hides the difference, so code that isn't about exactness never has to ask which one it is.

Where groups lie on the canvas is always a decimal, because people put them there by hand. Only places within a group are exact.

Joining two exact groups gives an exact one if the edges have exactly the same length, and the ring of both isn't too large. Otherwise the result is measured. Breaking a measured group can give exact halves again. Edges that are linked without lying on each other leave their groups as they are.

## How old files become exact

Files of the old app only have rounded decimals. `src/core/recognize` finds out what was meant, once, when such a file is opened:

1. **Angles.** Each corner is matched with a simple fraction of 180°. The more complicated the fraction, the closer it has to be. Together, the corners have to give the right sum.
2. **Lengths.** Each side has several simple candidates, such as φ for 1.62. Only those count with which the outline closes exactly. The last side of a typed tile took up what the others were off, so it may be off by more.
3. **Places.** The first tile stays, and the others are put against it, join by join. A tile that can be reached in two ways has to come to the same place both times, in whole numbers.
4. **Comparison.** No corner may move by more than 0.25 px, which is 0.07 mm on paper. Far from the middle of a group a little more is allowed, because corrections of typed sizes add up there.
5. **Strips.** They have to run through the same strands as before, and keep their colors.

If a step fails, the group stays measured and opens anyway. A file that opened in the old app is never refused for this. If edges only miss each other because of rounded sizes, the app says so and offers to join them, but doesn't do it by itself. Of the 82 designs of the site, that is only so for the three versions of Altair. They have tiles with angles that are no simple fraction.

This is the one place where tolerances decide about positions. How far something may move is in `RECOGNIZE` in `tolerances.ts`, and how doubtful a guess may be in `guess.ts` and `sides.ts`. Closeness alone never decides: a tile whose size only happens to be near a simple number has to keep it.

Sizes that someone types for a new tile aren't corrected silently. If they type 1.618, the app offers φ and says why.

## What stays in decimals

**Motifs aren't exact.** Their angles come from sliders and their control points are dragged. So strands, crossings, strips and crops are ordinary decimals, worked out from exact corners. All copies of a tile get their strands from the same calculation, so they always match. For these there are tolerances, and `tolerances.ts` says for each how far apart things really are in all designs.

## Overlaps: what was tried

The rules for tiles that would overlap are in `editor.md`. These other ways were tried or thought through, and are worse:

- **Exact arithmetic.** It can tell whether two corners are in the same place, but on which side of a line a corner is needs decimals anyway. It isn't missed: between exact tiles, a shared area is either less than 0.0002 px wide or more than 0.5 px. So 1 px is safe.
- **Clipper.** It gives an area, and a long sliver from rounding has a larger one than a small real overlap. What counts is how deep it is. But it is a good reference for tests.
- **Testing single points beside each edge.** That missed overlaps in about 1 of 1,000 awkward pairs.
- **Measured groups with a wider tolerance.** With 1 px, about 4% of the larger pieces of real tilings couldn't go back to their place, because a small error in the angle becomes several px at the other end. Even with 5 px, a few couldn't. So measured groups aren't checked at all.
- **A web worker.** It would copy the design and delay the marks, to save about 10 ms. For the rare groups with extremely long outlines, slices are enough.

## When you change something here

- **Commands keep exact groups exact,** with `exactSingle`, `mergeExactly` and `exactIfPossible`. `measuredGroup` in `commands/changeGroup.ts` is easier to use and gives the same picture, so no test may complain. But once a group is measured, so is everything that is joined to it later.
- **Exact sizes make things meet exactly.** A strand often ends exactly where another one starts, or a slit is exactly on a crease. With typed decimals, the same places are about 0.001 px apart. Decide such a tie by a rule, never by the last digit of a calculation. Otherwise a tile stays empty, or a strip goes on in another strand. `tests/unit/bentAtEdge.test.ts` draws the same tiling with exact and with typed sizes, and both have to give the same strips. Add a new motif to its list.
- **The designs in `tests/corpus` can't tell whether recognizing got better.** None of them has sizes with only two decimals, so a wider limit looks harmless there. `recognizeShape.test.ts` and `recognizeGroup.test.ts` look at both sides: how many rounded tiles are found, and how many tiles with sizes of their own are changed by mistake.

## Where the code is

| Folder or file | What it does |
|---|---|
| `src/core/exact` | Numbers: rings, angles, lengths, and reading them from what someone types |
| `src/core/model/exactShape.ts`, `exactGroup.ts` | Corners and edges of exact tiles, putting one tile against another |
| `src/core/recognize` | From decimals to exact shapes and places |
| `src/core/gap` | The gaps that a group encloses, and the tiles that fill them |
| `src/core/commands/exactGroups.ts` | Keeps groups exact when they are joined and broken |
