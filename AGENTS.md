# Working on Sliceform Studio

An editor for paper strip sliceforms: people put tiles with motifs together, see the strips of paper that they make, and save templates to cut them. It is a static site without any server code. The [README](README.md) says how to run, test and publish it, and [tools/README.md](tools/README.md) how to add designs to the gallery, and how photos, drawings and pictures of the app are made. This file is what an agent has to know on top of that.

## Read before you change something

| If it is about | Read |
|---|---|
| How something looks, reacts to a click or is ordered, or where its code belongs | `docs/editor.md` |
| How strips are drawn: wide strips, gaps, loose ends | `docs/strip-drawing.md` |
| Which strands make a strip, its slits, creases and lengths, over and under | "Tracing and outlines" in `docs/legacy-findings.md`, and the comments in `src/core/trace` |
| Colors of strips after an edit | `docs/paint-rules.md` |
| What a design or a file contains | `docs/file-format.md` |
| Places, angles and lengths, typed sizes, tolerances | `docs/exact-positions.md` |
| What the app before the rebuild did, its bugs, and what its files can contain | `docs/legacy-findings.md` |

The rules in there are decisions. If a task needs another rule, say so and ask. If behavior depends on many cases and has no rules yet, propose those first, short and without exceptions, and then write the code and a test for each. The tests keep them. Only a rule that holds beyond the feature goes into `docs/`.

Before you add a way to click, drag or select, look whether there is one for the same thing already. Then show a prototype that can be clicked, and wait for a yes.

## Where things are

| Folder | What |
|---|---|
| `src/core` | Everything about tiles, motifs, strips and files. No browser, no React |
| `src/editor`, `src/site` | The app in React, and the pages around it in Astro |
| `static` | Files that the site serves as they are |
| `tests/corpus`, `tests/recordings` | Designs from the app before the rebuild, and what that app made of them |
| `photos` | The author's photos. Not in git |

## Words

| Word | Meaning |
|---|---|
| Tile definition | A shape with its motif. All copies of it share both |
| Placed tile | One copy on the canvas |
| Group | Tiles that are joined and move together |
| Gap | An area that the tiles of a group enclose completely. In strips, it is the white area between them |
| Seam | The joined edges along which someone splits a group: across it, or as a loop |
| Detach | Take selected tiles off their group, along the border around them |
| Motif | The recipe for the lines in a tile, such as Star or Hankin |
| Strand | One line through a tile, from edge to edge |
| Strip | Strands that go on in each other over several tiles. One piece of paper |
| Exact, measured group | Tiles at places in whole numbers, or at rounded ones: from old files, or because a shape can't be exact |

The papers say "pattern" for a motif and for a strand. The code for motifs is in `src/core/pattern`.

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

1. Run the browser tests that are about it, in both browsers: `npm run build`, then `npm run test:e2e -- joining strips --project chromium`, and the same with `--project firefox`. All of them take about ten minutes. `docs/editor.md` says how to write one.
2. Look at it, in Firefox too, in light and dark mode, and in windows of 1440 × 900, 1024 × 768, 768 × 1024, 667 × 375 and 375 × 667, also with a panel, a selection or a message. Most faults were in low windows and in widths between phone and desktop. Tests don't see that something is ugly.
3. If port 4321 is taken, set `PORT` to another one for the tests. The server there can be somebody's running app. Playwright uses whatever answers on its port, so look which build that is.

Try a new rule on every design in `tests/corpus`, and look for one that breaks it. Designs that people really made do things that nobody thinks of. **But that isn't enough.** Again and again, all of them came out right while a rule was wrong. None of them has two of these at once: a crop, linked edges, inferred tiles, several groups. So also try motif sliders at their very ends, random crops, edges that touch but aren't joined, tiles that are thousands of times as long as the others or thinner than 2 px, and random edits. `tests/unit/editor/randomEdits.test.ts` mixes edits with undo and saving, so add a new command there. `tests/unit/anyMotif.test.ts` makes random motifs, and `tests/support/randomDesign.ts` random tiles.

`tests/recordings` is what the app before the rebuild really did. That app isn't here any more, but in commit `8157b6c`, together with the script that recorded it (`npm run record`). "Comparing with the previous version" in the README says how to run it. Never change a recording to make a test pass. If something differs on purpose, the test says so, and `docs/legacy-findings.md` why.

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
