# The file format

A `.slfm` file is JSON. The new app writes version 1: the `Design` type in `src/core/model/design.ts`, with a `version` in front. `tests/files/version-1.slfm` has every field and every variant that such a file can have.

| Version | Written by | Read by |
|---|---|---|
| 0.2, 0.3 | The legacy app | `src/core/slfm`, see "What files can contain" in `legacy-findings.md` |
| 1 | `saveDesign` in `src/core/file` | `openDesign`, which also passes older files on to `src/core/slfm` |

The legacy app can't open version 1.

## What is in a file

- **Everything the user made, and nothing that follows from it.** Strands, crossings, strips, outlines and lengths are computed when they are needed. So are the joins of an exact group. That is why files are about an eighth of the size of the legacy ones.
- **The view, which is the zoom and what part of the canvas is on the screen.** It isn't part of the artwork, but a design then opens the way it was left, and one from the gallery opens the way its author framed it. It has a line of its own at the end, so it is easy to skip when comparing files. Changing only the view is no reason to ask whether to save.
- **Not in a file:** the selection, undo steps, switches for beta features, dialogs.

Exact lengths, angles and places are whole numbers and are never rounded. Other numbers have all the digits that JavaScript has, so a design is the same after saving and opening. The one difference is that JSON has no -0, which becomes 0.

## Ids

In a file, everything is named by its place in its list, from 0. The tile `"2.15"` is `groups[2].tiles[15]`. So a design always gives the same text, whatever ids it has in the app, and ids stay short.

`openDesign` accepts any ids that are different from each other and replaces all of them with new ones. If it kept them, a tile added later could get an id that the file already uses.

The price is that lines change if something before them in the same list goes away: deleting the first tile of a group renames all the others in it. Ids that last would avoid that, but every part of the app that makes ids would then have to be sure never to repeat one from any earlier session, and a mistake would make a file that can't be opened.

## Layout

`layOut` puts what fits on one line on one line. Longer lists of objects have a line for each object. So a tile is a line, a painted strand is a line, and in git a small change to a design is a small change to the file. Fields are always in the order of the schema.

## Opening a file

1. `version` decides who reads the file. A version above `FILE_VERSION` gives the error `newerVersion`: the app has to be reloaded or updated.
2. `designSchema` checks each value by itself. If one is missing or of the wrong kind, the error is `malformed`, with the path of the first one.
3. `validateDesign` checks that the parts fit together, for example that a painted strip runs through tiles that exist and that exact shapes close. Otherwise the error is `inconsistent`, with a list of problems.
4. Settings are moved into the range of their sliders, and ids are replaced.

A file is opened completely or not at all. `designSchema` only compiles if it has exactly the fields of the `Design` type, so neither can change without the other.

**Unknown fields are ignored, and gone after saving.** That does no harm as long as every change to the format gets a new version, because a file of a known version then only has unknown fields if someone added them by hand.

## Changing the format

Raise the version for every change to what a file can contain or what it means, even for a new optional field. Without that, an older copy of the app would open the file, ignore the new field and drop it on the next save. Nothing changes for the format if only the code that reads it changes, or the limits of a slider.

To go from version 1 to version 2:

1. Change the `Design` type. `designSchema` stops compiling until it matches.
2. Set `FILE_VERSION` to 2.
3. In `openDesign`, turn a version 1 file into a version 2 file before `designSchema` reads it: a function `fromVersion1` in its own module, from JSON to JSON. It runs on files that nobody has checked yet, so it has to look at whatever it touches and leave the rest alone. The schema only ever knows the newest version. Version 3 then adds `fromVersion2`, and a version 1 file goes through both.
4. Add `tests/files/version-2.slfm` with every field and variant. Keep `version-1.slfm` as it is: from now on, its test only checks that it opens and gives the right design.
5. `importSlfm` makes a `Design`, not a file, so it has to fill in what is new. The compiler says where.
