# The file format

A `.slfm` file is JSON. The new app writes version `"1.0-beta"`: the `Design` type in `src/core/model/design.ts`, with a `version` in front and the `view` at the end. `tests/files/version-1.slfm` has every field and every variant that such a file can have.

| Version | Written by | Read by |
|---|---|---|
| 0.2, 0.3 | The legacy app | `src/core/slfm`, see "What files can contain" in `legacy-findings.md` |
| 1 | The first test versions of the new app, until 25 December 2026 | Nobody any more |
| "1.0-beta" | `saveDesign` in `src/core/file` | `openCurrent`, also in `src/core/file` |

`openDesign` opens a file of any version and passes it on to whoever reads it. The legacy app can't open files of the new one. Its versions are numbers, and those of the new one are strings.

**Beta** means that the format can still change at any time without a new version, and that a file can stop opening. `openDesign` then says `earlierBeta`, because that is more likely than damage. This ends at the launch, see "Changing the format".

Since 25 December 2026, crops belong to groups, edges that are glued where they are have a list of their own (`links`), and strands are never in a file. Before that, a file had one `crop` with `points` for the whole canvas, `planarJoins` and `nonPlanarJoins` in its groups, and `ownStrands` on single tiles. `src/core/file/olderBeta.ts` still reads those, with all that is in them. `tests/files/older-beta` has such files. That module can go when the format is frozen, unless somebody still has some.

The designs of the site in `static/slfm_files`, which are the gallery and the tilings to start with, are files of the current version. So opening one doesn't take the code for old files. `npm run designs` makes them from the files of the legacy app in `tests/corpus`, and a unit test says when it has to run again. Everybody opens them, so there is no window that their view could be of, and it is the plain canvas at 100%.

The editor also keeps designs in the storage of the browser. Those are files too, but `compactText` writes them: without layout and without the view, because it runs every few seconds while someone works.

## What is in a file

- **Everything the user made, and nothing that follows from it.** Strands, crossings, strips, outlines and lengths are computed when they are needed. That goes for inferred tiles too, whose strands depend on the tiles next to them. So are the joins of an exact group. That is why files are much smaller than the legacy ones: about a tenth of the size for most, and far less for version 0.2.
- **The view, which is the zoom and what part of the canvas is on the screen.** It isn't part of the design. `saveDesign` gets it separately, and `openDesign` ignores it, so a file without one opens too. The editor always opens a design with all of it in view, because the view in a file was made for a window of another size. It has a line of its own at the end, so it is easy to skip when comparing files.
- **Not in a file:** the selection, undo steps, switches for beta features, dialogs.

Exact lengths, angles and places are whole numbers and are never rounded. Other numbers have all the digits that JavaScript has, so a design is the same after saving and opening. The one difference is that JSON has no -0, which becomes 0.

## What the numbers mean

The types in `design.ts`, `tile.ts` and `exact/ring.ts` say what each field is. This is what they share:

- **Units.** Places are in px, and y points down, so turning goes clockwise on the screen. An edge of length 1 is 50 px long. A matrix is written as in SVG: `x' = a·x + c·y + e` and `y' = b·x + d·y + f`. `toGroup` and `toCanvas` only turn and move things. `view` leads from the canvas to the screen. In `settings`, the sizes on paper are in px too, 90 to an inch. They have up to three decimals, so that a size in mm with one decimal is the same number again.
- **Tiles.** Vertices are numbered from 0, clockwise, and edge i runs from vertex i to vertex i + 1. The origin of a tile is the mean of its vertices. In a regular tile edge 0 points left, in an exact one right. A place on an edge is a `proportion`, which is 1 at the first vertex of the edge and 0 at the second.
- **Exact shapes.** An angle is num/den · 180°, inside the tile at the vertex with the same number. A side is (integer + Σ coeff · 2cos(angle)) / denominator edges long.
- **Exact groups.** With `order` Q and `denominator` D, edge 0 of a tile points in the direction `rotation` · 180°/Q, where 0 is right. Vertex 0 is at 50/D · Σ vₖ · (cos(k · 180°/Q), sin(k · 180°/Q)) px, where vₖ are the numbers in `vertex0`, from k = 0. There are φ(2Q) of them, and no two lists mean the same place. Two edges are joined if each starts where the other ends.
- **Strands.** `strand` is the place of a strand in the list that the motif of the tile draws, from 0, before anything is cropped. The lists come from `generateStrands` in `src/core/pattern`. That of an inferred tile comes from `fillTile`, by the tiles that are joined or linked to it. What both give, and in which order, is therefore a part of the format.
- **Groups, joins and links.** A group is one flat piece: its tiles lie edge to edge and move together. A measured group lists its `joins`. `links` are pairs of edges that are glued although they are apart in the drawing, as in the net of a cube, within a group or between two. An edge has one partner at most. Strips go on over both. The order of the links decides which group of a surface comes first when strips are traced.
- **Crops.** `crop` has the corners of a convex polygon in the coordinates of its group, or is null. On the screen, the polygon is to the left of the way from one corner to the next. With `isOn: false` it cuts nothing and only keeps its corners. A crop that is on and links exclude each other within a group. No command makes both, but a file that has them opens.

## Ids

Nothing has an id in a file. Everything is named by its place in its list, from 0: the tile `"2.15"` is `groups[2].tiles[15]`, and the definition `"4"` is `palette[4]`. So a design always gives the same text, whatever ids it has in the app.

`openDesign` gives everything a new id. With the names in the file, a tile that is added later could get one that is already used.

If a tile goes away, the lines of the tiles after it stay as they are. Only what refers to them changes: joins of measured groups, links and paint.

## Paint

A painted strip is a list of the strands that it ran through. Each is a pair, `["0.2",5]`: strand 5 of tile 0.2. If a crop line cut the strand, two more numbers say which part of it is painted, from 0 to 1: `["0.2",5,0,0.4]`. What a crop hides of a painted strip is there too, as a list of its own. If a file has two colors on one strip, `openDesign` decides by `paint-rules.md`. All other parts of a file have the names of their fields, but a painted design has hundreds of strands, and with names they were most of the file.

## Layout

`layOut` puts what fits into 100 characters on one line. Longer lists of objects have a line for each object. So a tile is a line, a painted strip is a line, and in git a small change to a design is a small change to the file. Fields are always in the order of the schema. None of this matters for opening a file.

## Why it is JSON

A binary format such as Protocol Buffers was considered and isn't worth it. The files are small because they have nothing in them that follows from the rest: the median of the 82 designs on the site went from 50 kB to 5.3 kB. JSON does repeat the names of the fields, but plain gzip takes care of that and gets to 1.2 kB. In a test in December 2026, a binary encoding saved about half a kilobyte more. For that, people couldn't read a file any more, git couldn't compare two versions line by line, and nobody could repair a damaged one by hand.

## Opening a file

1. `version` decides who reads the file. The editor tries `openCurrent` first and only loads `openDesign`, with all the code for old files, if it is something else. One that this app doesn't know gives the error `newerVersion`: the app has to be reloaded or updated.
2. `designSchema` checks each value by itself. If one is missing, of the wrong kind or impossibly large, the error is `malformed`, with the path of the first one. The path is empty if there are too many mistakes to list.
3. `validateDesign` checks that the parts fit together, for example that a painted strip runs through tiles that exist and that exact shapes close. Otherwise the error is `inconsistent`, with a list of problems.
4. Settings are moved into the range of their sliders, and everything gets an id.

During the beta, `malformed` and `inconsistent` are the `flaw` of the error `earlierBeta`. A design from an old file goes through steps 2 and 3 as well, so whatever opens can be opened again after saving. A path then says where the mistake is in the design, not in the old file.

A file is opened completely or not at all. `designSchema` only compiles if it has exactly the fields of the `Design` type, so neither can change without the other.

**Unknown fields are ignored, and gone after saving.** That does no harm as long as every change to the format gets a new version, because a file of a known version then only has unknown fields if someone added them by hand.

## Changing the format

**During the beta,** change the `Design` type, `designSchema` and `tests/files/version-1.slfm`, and run `npm run designs`. The owner has designs in files and in the browser, so either `olderBeta.ts` learns to read what they have, or they agree that it is lost. `isCurrent` in `openCurrent.ts` has to tell those files from new ones. Otherwise a field that is missing in them counts as damage, and `olderBeta.ts` never sees them.

**At the launch,** set `FILE_VERSION` to `"1.0"` and let `openCurrent` return a flaw as it is. Count files of the beta as `earlierBeta` for good, like those of version 1. Then run `npm run designs`: until that is done, the designs of the site are files of the beta, and none of them opens. From that day on, `tests/files/version-1.slfm` never changes, and this applies:

Raise the version for every change to what a file can contain or what it means, even for a new optional field. Without that, an older copy of the app would open the file, ignore the new field and drop it on the next save. Nothing changes for the format if only the code that reads it changes, or the limits of a slider.

**What a motif draws is part of the format,** although it isn't in the file: a painted strip names its strands by their numbers. If a motif lists its strands in another order, or draws one more, the colors in every saved file move to other strands. So that needs a new version too, and the function that reads the old one has to give the strands their new numbers. The same goes for how vertices and edges are numbered.

To go from version 1.0 to 1.1:

1. Change the `Design` type. `designSchema` stops compiling until it matches.
2. Set `FILE_VERSION` to `"1.1"`.
3. In `openDesign`, turn a file of version 1.0 into one of version 1.1 before `designSchema` reads it: a function `fromVersion1_0` in its own module, from JSON to JSON. It runs on files that nobody has checked yet, so it has to look at whatever it touches and leave the rest alone. The schema only ever knows the newest version. The version after that adds a second function, and a file of version 1.0 goes through both.
4. Add `tests/files/version-1.1.slfm` with every field and variant. Keep `version-1.slfm` as it is: from now on, its test only checks that it opens and gives the right design.
5. `importSlfm` makes a `Design`, not a file, so it has to fill in what is new. The compiler says where.
6. Run `npm run designs`, so that the designs of the site don't need that function. If some of them were made in the new app by then, open those and save them again.
