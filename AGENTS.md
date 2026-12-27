# Working on Sliceform Studio

An editor for paper strip sliceforms: people put tiles with motifs together, see the strips of paper that they make, and save templates to cut them. It is a static site without any server code. The [README](README.md) says how to run, test and publish it, and [tools/README.md](tools/README.md) how to add designs to the gallery, and how photos, drawings and pictures of the app are made. The README also says what is in which folder. This file is what an agent has to know on top of that.

## Read before you change something

Only read what your task is about. Texts, pictures, the pages of the site and most small fixes need none of these.

| If you change | Read |
|---|---|
| Buttons, bars, panels, tools or colors of the editor, or what a click, a drag or a key does | `docs/editor.md` |
| How tiles are selected, joined, linked, cropped, detached or split, or how gaps are filled | `docs/tiles-and-groups.md` |
| How strips are drawn: wide strips, gaps, loose ends | `docs/strip-drawing.md` |
| Colors of strips after an edit | `docs/paint-rules.md` |
| What a design or a file contains, or what a motif draws | `docs/file-format.md` |
| Places, angles and lengths, typed sizes | `docs/exact-positions.md` |
| Browser tests | `tests/e2e/AGENTS.md` |

The rules in there are decisions. If a task needs another rule, say so and ask. If behavior depends on many cases and has no rules yet, propose those first, short and without exceptions, and then write the code and a test for each. The tests keep them. Only a rule that holds beyond the feature goes into `docs/`.

Before you add a way to click, drag or select, look whether there is one for the same thing already. Then show a prototype that can be clicked, and wait for a yes.

## Words

| Word | Meaning |
|---|---|
| Tile definition | A shape with its motif. All copies of it share both |
| Placed tile | One copy on the canvas |
| Group | Tiles that are joined and move together |
| Gap | An area that the tiles of a group enclose completely. In strips, it is the white area between them |
| Seam | The joined edges along which someone splits a group: across it, or as a loop |
| Detach | Take selected tiles off their group, along the border around them |
| Motif | The recipe for the lines in a tile, such as Star or Hankin. Its code is in `src/core/pattern` |
| Strand | One line through a tile, from edge to edge |
| Strip | Strands that go on in each other over several tiles. One piece of paper |
| Exact, measured group | Tiles at places in whole numbers, or at rounded ones: from old files, or because a shape can't be exact |
| Relation | What the app calls a constraint in "Adjust lines" |

## Rules for code

- `src/core` is pure and strictly typed. What can go wrong because of a person is a `Result`, and the editor finds the words. Nothing but the core's `commands` changes a design.
- New tolerances go into `src/core/tolerances.ts`, each with its reason. First see whether exact numbers do without.
- Colors and sizes have names in `src/editor/theme.css`, with a value for light and one for dark mode. No others in components. Colors of paper are something else: they are data, and the same in both modes.
- A `switch` over kinds ends in `assertNever`. Ids and indexes are branded in `src/core/brand.ts`, without `as` elsewhere.
- No circles among folders. `src/editor/ui` knows nothing of the rest. `imports.test.ts` checks that.
- A comment says what the code can't: a reason, a unit, a trap. It doesn't retell the code.
- Texts in the app are short and plain, and say what happens and what to do.

## How to check your work

```
npm run check
```

This runs types, lint and all unit tests at the same time, and takes about a minute. For everything that people see, also:

1. Run the browser tests that are about it, in both browsers: `npm run build`, then `npm run test:e2e -- joining strips --project chromium`, and the same with `--project firefox`. All of them take about ten minutes.
2. Look at it, in Firefox too, in light and dark mode, and in windows of 1440 × 900, 768 × 1024 and 375 × 667. Tests don't see that something is ugly.
3. If port 4321 is taken, set `PORT` to another one for the tests. The server there can be somebody's running app. Playwright uses whatever answers on its port, so look which build that is.

Try a new rule for tiles or strips on every design in `tests/corpus`, which people made with the app before the rebuild. **That isn't enough:** none of them has two of a crop, linked edges, inferred tiles and several groups at once. So also try random ones. `randomEdits.test.ts` mixes edits with undo and saving, so add a new command there. `anyMotif.test.ts` makes random motifs, and `tests/support/randomDesign.ts` random tiles.

`tests/recordings` is what the app before the rebuild really did. Never change a recording to make a test pass. If something differs on purpose, the test says so and why. "Comparing with the previous version" in the README says how to run that app, and `git show 9cbbc4d:docs/legacy-findings.md` lists its bugs.

## What to document

**For people who use the app,** consider the top entry of `CHANGELOG.md` and the docs (`src/site/docs`) for every feature. The tutorial (`src/site/tutorial`) only if core functionality changes.

**For developers and agents,** a feature normally adds nothing to this file or to `docs/`. They hold decisions that a later change could break without a test noticing. If one of those changes, change the text that is there, and don't add to it. Everything else has a better place:

| What | Where |
|---|---|
| A reason, a unit or a trap in one place of the code | A comment there |
| What exactly happens in a case | The name of a test |
| What was tried, measured or decided against | The commit message |
| How to run a script | `tools/README.md` |

`tests/unit/docs.test.ts` fails if a file gets too long. Then take something out. Never raise a limit without asking.

In all of these, rather be brief than complete. Leave out:

- Changes that are only about looks.
- What people expect of any software, such as that undo takes back a change, that "Cancel" cancels, or that dark mode follows the system. Test it, but don't explain it.

## What changes together

| If you change | Also change |
|---|---|
| How the app looks | `npm run pictures`, all of them, because a bar or an icon is in many. Those that stay the same come out as the same file. Look at the new ones: a scene can go wrong without an error |
| What a file can contain, or what a motif draws | What `docs/file-format.md` says under "Changing the format", also about files that people have |
| Which photos the site uses, or their crop | `npm run photos`, and commit `src/site/photos.json` |

## Be careful with

- **`photos`:** the photos aren't in git, and this can be the only copy. Never delete or overwrite one. A new checkout or worktree has none, and needs `static/photos` from another one or `npm run photos -- <folder with the photos>`.
- **Worktrees:** if the packages are only in the main checkout, `npm run dev` can't load them. Use `npm run build` and `npm run preview`, or run `npm install` in the worktree.
- **Publishing:** never push, open a pull request or publish the site unless you were asked to.
- **What the site says about its author:** don't change it without asking.
- **Ideas for new features:** they don't belong in this repository, which is public. Not in docs, comments or tests either.
