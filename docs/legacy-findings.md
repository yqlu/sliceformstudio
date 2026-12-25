# What the legacy app gets wrong

Found while recording the legacy app in phase 1 of the rebuild. Line numbers refer to `public/js/`. "Read" means found by reading the code, not by running it. The recordings are in `tests/recordings/scenarios/`.

Phase 2 of the rebuild copies the legacy behaviour so that every difference from the recordings is a porting mistake. The fixes come after that, each in its own commit with a test that states the new behaviour. A recording is never edited: a test that now expects something else says so and why.

The author agreed with the decisions below on 2026-12-25 and can change any of them.

## Core: fix in phase 2.5

### Tracing and outlines

| Today | New behaviour | Where |
|---|---|---|
| A contradiction in over/under is never reported. There are three kinds: two even crossings, an even and an odd one, or two odd ones that disagree. | Check every crossing and return `inconsistentOverUnder` with the place. | `traceModel.js:1061`, `over-under` |
| A loop whose start and end meet in a straight line gets a crease that shouldn't be there. If the loop has no crease at all, the whole strip is repeated and comes out twice as long. | Start the loop at a crease or crossing. Without any crease, the tab is one space long, not the whole loop. | `traceModel.js:228`, `strip-joints` |
| A loop made of one strand with no crossing at the seam stops strip view from opening. | Trace it like any other loop. | `traceModel.js:876` |
| Two strands of a tile can end where the neighbour has only one. If the one without a partner is traced first, it bounces into the other, the neighbour then claims that one too, and strip view doesn't open. | Pair up the ends at an edge once, so every strand end belongs to exactly one strip. | `traceModel.js:88`, `831` |
| A strand keeps its "crosses" mark at a tile edge even if cropping removed every other strand there, and the outline step fails. | Outline it without a strip on top. | `traceModel.js:681`, `702`, `crop-clicks` |
| The strand on the adjoining tile is looked up at the same proportion instead of 1 − proportion, so crossings away from the middle of an edge can find the wrong one. Read. | Use 1 − proportion. | `traceModel.js:679`, `700` |
| Outlines are cached by shape rounded to 0.1 px. | Drop the cache if speed allows, otherwise key it exactly. | `traceModel.js:456` |
| Index 0 is dropped when looking for crossings along a strip. Never seen to happen. | Keep it. | `traceModel.js:492`, `506` |
| Nearly parallel segments are compared without wrapping angles, so a nearly straight corner stays if the strand runs towards −x. Several small turns in a row all go, even if they add up to more than 4°. | Wrap the difference, and measure from the last segment that was kept. | `patternModel.js:480`, `motifs-merge` |

### Colors

| Today | New behaviour | Where |
|---|---|---|
| When a crop line cuts one strand into two strips, the strand remembers only the last one. On the next trace colors move, spread or vanish. | A strip takes the color of the saved strip that it shares the most strands with. | `traceModel.js:288`, `paint-crop` |
| Confirming the pattern editor drops the color of every strip that only crosses edited tiles, even if nothing changed. | Nothing changes if the motif didn't. Otherwise a color follows a strand to the new one between the same two edges. | `controller.js:522`, `paint-edit` |
| Recoloring a group to another group's color leaves two groups with the same color. | Merge them. | `traceModel.js:1249` |

### Motifs and inference

| Today | New behaviour | Where |
|---|---|---|
| Inference copies the neighbour's angle and position without mirroring them, which only works for motifs symmetric about the middle of an edge. | Mirror them. | `controller.js:710`, `infer` |
| Two rays that can't be paired make Infer stop halfway through the tiles. | Leave that tile empty, report it and go on. | `patternModel.js:434` |
| Extended Rosette throws and Hankin draws nothing at some values their own sliders allow. | Return no strands and say so. | `patternModel.js:377`, `706`, `motifs-regular` |
| Mirrored rays that are parallel meet about 10^17 px away. | Treat them as not meeting. | `patternModel.js:290` |
| Only corners are checked for leaving the tile, so a straight strand across the notch of a concave tile passes. | Check the segments too. | `patternModel.js:549` |

### Joining

| Today | New behaviour | Where |
|---|---|---|
| An edge that is already joined can be joined again. The old partner keeps pointing to it, strip view stops opening, and the broken link is saved. With Planar on, the tiles are stacked on top of each other. | Refuse. An edge has at most one partner. | `assembleModel.js:236`, `244`, `non-planar` |
| Breaking a join between two edges of the same tile throws and loses that tile's other joins. | Remove just that join. | `assembleModel.js:49` |
| With Planar off, edges of very different length can be joined inside a group. | Same length rule everywhere. Files that already contain such a join still open. | `assembleModel.js:137` |
| How far a copy lands from the original depends on the zoom level, and two copies land in the same place. | A fixed offset, and each copy further along. | `model.js:128` |

### Optimizer

| Today | New behaviour | Where |
|---|---|---|
| A step that leaves a motif without strands is accepted. The run then never ends and the tile stays empty. | Refuse the step, like any other that changes the crossings. | `optimizeModel.js:666` |
| Exactly parallel segments can give NaN, which the search treats as "not better". | Clamp the cosine. | `optimizeModel.js:180` |
| The first search step has no limit and never returns on a function that levels off. | Limit it. | `nlp.js:19` |
| A run can end outside the slider's range (a Hankin angle of 100°). | Keep to the range. | `optimize-constraints` |
| The penalty for leaving the tile uses the control points, not the drawn corners. With mirrored rays that are extended, the last point only sets a direction and may well be outside. | Use the drawn corners. Check that the video's runs still end as well as they do now. | `optimizeModel.js:705` |

## Interface: don't rebuild these, phases 4 to 6

The new design removes many of them by itself: strips are always computed from the current design, so nothing can be out of date.

**Tiles**
- Copy and Delete do nothing after a normal quick click on a palette tile (`controller.js:80`).
- A click on a joined edge acts on the first highlighted edge on the page, not the one under the mouse (`controller.js:18`).
- Strip view fails to open without telling the user (`controller.js:1084`).
- Strips are out of date after pressing Infer, after the crop switch, and within 250 ms of a join.
- Turning off a beta switch can leave its effect on: Planar stays off, and the crop stays.
- Zoom to fit can put crop points under the bar that resizes the canvas.

**Pattern editor**
- Several custom patterns can't be edited together, although the code is written for it (`patternModel.js:878`): selecting always drops back to one (`controller.js:181`). The docs only describe one active pattern. Build it to work for several.
- Deleting two selected patterns throws (`patternModel.js:878`).
- Opening or selecting a pattern can change it, and closing without Confirm can keep changes (`components.js:85`, `controller.js:678`).
- Changing the motif can leave the sliders of the old one (`controller.js:675`).
- Mistakes in a typed edge list are only written to the console.
- Raising the number of control points by more than one puts the new ones on top of each other.

**Strips and export**
- A reopened painted design can't be saved until strip view has been opened (`serializeModel.js:191`).
- The outline switch is ignored after a trace (`traceModel.js:1133`).
- The sizes in the cutting dialog are out of date after moving the extension slider, and cover all strips instead of the color being downloaded.
- Mistakes in typed JSON strips give no message, and negative lengths are accepted.

**Optimizer**
- All constraints of one type share one target value (`optimizeModel.js:213`).
- A constraint that fails while being added stays in the list.
- Picking a straight Star or Hankin strand throws (`optimizeModel.js:117`).

## Keep on purpose

- **The drawn depth is rounded down, and rounding errors decide it at the default angle.** A 12-sided Rosette at 15° draws depth 5 when 6 is chosen (`patternModel.js:654`). Changing this would change how saved designs look.
- **Mirrored rays count as collinear with a tolerance of 1, not the 0.01 in the config,** because the code reads a name that doesn't exist (`patternModel.js:290`). Same reason.
- **Breaking an edge splits the group in two** and often removes more joins than the clicked one. The rule in the handoff matched all 292 recorded breaks.
- **Three strands through one point give two slits in the same place.** Paper can't do this, so warn about it later instead of moving slits.

## What files can contain

- Version 0.2 was written in November and December 2015, sometimes with the ending `.wlpr`. Placed tiles have no crossings, so the legacy app can't open strip view for most of these files. They have no painted strips.
- A version 0.2 palette can lack definitions that placed tiles use. Take the shape from the tile. In version 0.3 the shape is lost.
- A group's position can be `null`.
- `colorMap` can hold `null` entries and strips with nothing left in them.
- `symmetrySpec` can disagree with `isSymmetric` and `isCropped`. The last two decide what is drawn.
- Motif values can lie outside their slider's range.
- Crop points can be out of date if the design was moved after cropping. In one real file they are 166 px off.
- A palette tile has its own stored rotation, and new copies start with it.
