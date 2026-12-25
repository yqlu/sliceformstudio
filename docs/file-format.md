# The file format

A `.slfm` file is JSON. The new app writes version 1: the `Design` type in `src/core/model/design.ts`, with a `version` in front and the `view` at the end. `tests/files/version-1.slfm` has every field and every variant that such a file can have.

| Version | Written by | Read by |
|---|---|---|
| 0.2, 0.3 | The legacy app | `src/core/slfm`, see "What files can contain" in `legacy-findings.md` |
| 1 | `saveDesign` in `src/core/file` | `openDesign`, which also passes older files on to `src/core/slfm` |

The legacy app can't open version 1.

The editor also keeps designs in the storage of the browser. Those are files of version 1 too, but `compactText` writes them: without layout, without the view and with the ids of the session, because it runs every few seconds while someone works.

## What is in a file

- **Everything the user made, and nothing that follows from it.** Strands, crossings, strips, outlines and lengths are computed when they are needed. So are the joins of an exact group. That is why files are much smaller than the legacy ones: about an eighth of the size for most, and far less for version 0.2.
- **The view, which is the zoom and what part of the canvas is on the screen.** It isn't part of the design. `saveDesign` gets it separately, and `openDesign` ignores it, so a file without one opens too. The editor always opens a design with all of it in view, because the view in a file was made for a window of another size. It has a line of its own at the end, so it is easy to skip when comparing files.
- **Not in a file:** the selection, undo steps, switches for beta features, dialogs.

Exact lengths, angles and places are whole numbers and are never rounded. Other numbers have all the digits that JavaScript has, so a design is the same after saving and opening. The one difference is that JSON has no -0, which becomes 0.

## What the numbers mean

The types in `design.ts`, `tile.ts` and `exact/ring.ts` say what each field is. This is what they share:

- **Units.** Places are in px, and y points down, so turning goes clockwise on the screen. An edge of length 1 is 50 px long. A matrix is written as in SVG: `x' = a·x + c·y + e` and `y' = b·x + d·y + f`. `toGroup` and `toCanvas` only turn and move things. `view` leads from the canvas to the screen.
- **Tiles.** Vertices are numbered from 0, clockwise, and edge i runs from vertex i to vertex i + 1. The origin of a tile is the mean of its vertices. In a regular tile edge 0 points left, in an exact one right. A place on an edge is a `proportion`, which is 1 at the first vertex of the edge and 0 at the second.
- **Exact shapes.** An angle is num/den · 180°, inside the tile at the vertex with the same number. A side is (integer + Σ coeff · 2cos(angle)) / denominator edges long.
- **Exact groups.** With `order` Q and `denominator` D, edge 0 of a tile points in the direction `rotation` · 180°/Q, where 0 is right. Vertex 0 is at 50/D · Σ vₖ · (cos(k · 180°/Q), sin(k · 180°/Q)) px, where vₖ are the numbers in `vertex0`, from k = 0. There are φ(2Q) of them, and no two lists mean the same place. Two edges are joined if each starts where the other ends.
- **Strands.** `strand` is the place of a strand in the list that the motif of the tile draws, from 0, before anything is cropped. For a tile with `ownStrands` it is the place in that list. The lists come from `generateStrands` in `src/core/pattern`. An end of a strand in `ownStrands` has an `angle` if the strand bends right at the edge, because then nothing else says how it goes on in the next tile.

## Ids

In a file, everything is named by its place in its list, from 0. The tile `"2.15"` is `groups[2].tiles[15]`. So a design always gives the same text, whatever ids it has in the app, and ids stay short.

`openDesign` accepts any ids that are different from each other and replaces all of them with new ones. If it kept them, a tile added later could get an id that the file already uses.

The price is that lines change if something before them in the same list goes away: deleting the first tile of a group renames all the others in it, and the painted strands on them. Breaking a large group in two changes most of the file. Ids that last would avoid that, but every part of the app that makes ids would then have to be sure never to repeat one from any earlier session, and a mistake would make a file that can't be opened.

## Layout

`layOut` puts what fits into 100 characters on one line. Longer lists of objects have a line for each object. So a tile is a line, a painted strand is a line, and in git a small change to a design is a small change to the file. Fields are always in the order of the schema. None of this matters for opening a file.

## Opening a file

1. `version` decides who reads the file. A version above `FILE_VERSION` gives the error `newerVersion`: the app has to be reloaded or updated.
2. `designSchema` checks each value by itself. If one is missing, of the wrong kind or impossibly large, the error is `malformed`, with the path of the first one. The path is empty if there are too many mistakes to list.
3. `validateDesign` checks that the parts fit together, for example that a painted strip runs through tiles that exist and that exact shapes close. Otherwise the error is `inconsistent`, with a list of problems.
4. Settings are moved into the range of their sliders, and ids are replaced.

A design from an old file goes through steps 2 and 3 as well, so whatever opens can be opened again after saving. A path then says where the mistake is in the design, not in the old file.

A file is opened completely or not at all. `designSchema` only compiles if it has exactly the fields of the `Design` type, so neither can change without the other.

**Unknown fields are ignored, and gone after saving.** That does no harm as long as every change to the format gets a new version, because a file of a known version then only has unknown fields if someone added them by hand.

## Changing the format

Raise the version for every change to what a file can contain or what it means, even for a new optional field. Without that, an older copy of the app would open the file, ignore the new field and drop it on the next save. Nothing changes for the format if only the code that reads it changes, or the limits of a slider.

**What a motif draws is part of the format,** although it isn't in the file: a painted strip names its strands by their numbers. If a motif lists its strands in another order, or draws one more, the colors in every saved file move to other strands. So that needs a new version too, and the function that reads the old one has to give the strands their new numbers. The same goes for how vertices and edges are numbered.

To go from version 1 to version 2:

1. Change the `Design` type. `designSchema` stops compiling until it matches.
2. Set `FILE_VERSION` to 2.
3. In `openDesign`, turn a version 1 file into a version 2 file before `designSchema` reads it: a function `fromVersion1` in its own module, from JSON to JSON. It runs on files that nobody has checked yet, so it has to look at whatever it touches and leave the rest alone. The schema only ever knows the newest version. Version 3 then adds `fromVersion2`, and a version 1 file goes through both.
4. Add `tests/files/version-2.slfm` with every field and variant. Keep `version-1.slfm` as it is: from now on, its test only checks that it opens and gives the right design.
5. `importSlfm` makes a `Design`, not a file, so it has to fill in what is new. The compiler says where.
