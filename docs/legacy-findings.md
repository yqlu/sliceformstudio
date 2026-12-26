# What the legacy app gets wrong

Found while recording the legacy app in phase 1 of the rebuild and while porting it in phase 2. Line numbers refer to `public/js/`. "Read" means found by reading the code, not by running it. The recordings are in `tests/recordings/scenarios/`.

Phase 2 of the rebuild copies the legacy behaviour so that every difference from the recordings is a porting mistake. The fixes come after that, each in its own commit with a test that states the new behaviour. A recording is never edited: a test that now expects something else says so and why.

The author agreed with the decisions below on 2026-12-25 and can change any of them. Rows marked **New** were found in phase 2, after that. They follow the same rule: fix what loses work or makes wrong paper, keep what would change how saved designs look.

## Core: fixed in phase 2.5

Everything in these tables is fixed, one commit each, with a test that names the recordings that differ now. The tables say what the new app does.

### Tracing and outlines

| Today | New behaviour | Where |
|---|---|---|
| A contradiction in over/under is never reported. There are three kinds: two even crossings, an even and an odd one, or two odd ones that disagree. | Check every crossing and return the places where both strips are on the same level. Strip view still opens. No recorded or private design has any: the 24 in `old/fireworks_175_tiles` came from the wrong seam, see below. | `traceModel.js:1061`, `over-under` |
| A loop whose start and end meet in a straight line gets a crease that shouldn't be there. If the loop has no crease at all, the whole strip is repeated and comes out twice as long. | Start the loop at a crease or crossing. Without any crease, the tab is one space long, not the whole loop. A loop without a crease or a slit still gets one crease, to mark where the tab begins. | `traceModel.js:228`, `strip-joints` |
| **New.** If a loop crosses nothing at its seam, the wrong section can end up in front. The strip is then drawn with a jump of up to 56 px and stops alternating between over and under. In other loops the point at the seam is there twice, which draws spikes of up to 2.6 px. | Join the last section to the first, once. | `traceModel.js:872`, `old/fireworks_175_tiles`, `gallery/estuary` |
| **New.** Over and under are decided by place, within 1 px, and plain ends count as crossings. If a crop line passes just behind a crossing, or tiles overlap, strips clash that don't have to. | Go by the strips that really cross. | `traceModel.js:1061` |
| **New.** Where a strip goes over an edge and another one ends there, only one of the two tiles knows that they cross. Whether there is a slit depends on the order of the tiles. | A crossing counts if either tile sees it. | `traceModel.js:88`, `over-under` |
| **New.** If a crop line cuts a strand close to its first corner, its angle changes, and the strip ends at the edge of the tile instead of going on. | Match strands as they are before cropping. | `patternModel.js:33` |
| **New.** Crossings within 1% of a corner or an end of a strand get no slits, so the strips can't be put together there. | Count every crossing when tracing. A corner that only touches a strand still gets none. Motifs and the optimizer keep the old rule, because strands that bend at the same place are no crossing for them. | `2D.js:123` |
| **New.** If a crop line passes less than 1 px behind a crossing, the slit is at the very end of the paper. On a long crop line, the same crossing can also give two slits. | Extend the strip like at any other crossing, with one slit. The same goes for strands that cross right in front of an edge, also if there is a crease in between. | `crop-clicks` |
| **New.** A strip that bounces into a strand at the same angle folds back on itself, but gets no crease there. | Every bounce is a crease. | `traceModel.js:88` |
| **New.** If a strip bends within 1 px of the crossing where it goes under, both strips are drawn on top of each other. | Leave the usual gap. | commit `1e067db` |
| **New.** In the drawing, a strip that jumps at a non-planar join got a line across the design, and a loop that crosses one strip twice went over both times. | Draw them as they are. | commits `4434887`, `ec381ae` |
| **New.** A strand that starts and ends on the same edge is listed there only once, by its start. Its other end is left hanging and the neighbour's crossing is missed. | List both ends, and match ends instead of strands. | `patternModel.js:9` |
| A loop made of one strand with no crossing at the seam stops strip view from opening. | Trace it like any other loop. | `traceModel.js:876` |
| Two strands of a tile can end where the neighbour has only one. If the one without a partner is traced first, it bounces into the other, the neighbour then claims that one too, and strip view doesn't open. | Pair up the ends at an edge once, so every strand end belongs to exactly one strip. | `traceModel.js:88`, `831` |
| A strand keeps its "crosses" mark at a tile edge even if cropping removed every other strand there, and the outline step fails. | Outline it without a strip on top. | `traceModel.js:681`, `702`, `crop-clicks` |
| The strand on the adjoining tile is looked up at the same proportion instead of 1 − proportion, so crossings away from the middle of an edge can find the wrong one. Read. | Use 1 − proportion. | `traceModel.js:679`, `700` |
| Outlines are cached by shape rounded to 0.1 px. | No cache. All outlines of Strata take about 55 to 80 ms without it, and a finer key was still off by up to 0.17 px. | `traceModel.js:456` |
| **New.** What covers the end of a strip on a crop line is the first strand within 0.001 of the line's length, not the nearest one. | Only what is within 0.05 px, on a line of any length. | `traceModel.js:648` |
| **New.** Where two strips cross twice in a row, each is cut along all of the other one, also at the crossing where it is on top. That leaves white holes in 36 places of `starter/18filler` and 20 of `starter/pentagonrhomb`, only in the drawing. | Each crossing cuts only where it is itself. If the strips are so wide that both crossings run into each other, they change places halfway. | commit `4d8175c` |
| **New.** Strips that are too wide for the gaps between them cut each other away, and a gap that had closed opens again as a white hole. | Strips get wider until they meet, and where they have met, neither goes any further. So a gap that has closed stays closed, and looks the same at each larger width (`docs/strip-drawing.md`). | commit `2df8240` |
| **New.** A strip that crosses itself right beside a corner covers its own end there, so the crossing is missing in the drawing. | What passes over an end is found by the crossing and not by its place. | `traceModel.js:648` |
| Index 0 is dropped when looking for crossings along a strip. Never seen to happen. | Keep it. | `traceModel.js:492`, `506` |
| **New.** If a strip crosses another one exactly in its own corner, the slit is right on the crease, and there is a length of 0 between them. The cutting dialog then says that the shortest segment is 0. | Leave it out of the shortest segment. | `traceModel.js:969` |
| Nearly parallel segments are compared without wrapping angles, so a nearly straight corner stays if the strand runs towards −x. Several small turns in a row all go, even if they add up to more than 4°. | Wrap the difference. Only drop corners while all segments of the merged piece are within 4° of each other. Also, a real corner within 1 px of a slight one no longer goes with it. | `patternModel.js:480`, `motifs-merge` |

### Cropping

| Today | New behaviour | Where |
|---|---|---|
| **New.** Pieces of strands disappear. With random crop corners this hit about 1% of the tiles. Three causes: a segment that cuts across a corner of the region away from its middle, one that starts on a crop line, and one that enters through a corner of the region. | Keep exactly the part of each strand that lies inside the region. | `cropModel.js:282`, `221`, `285` |
| **New.** Points that are in line except for rounding give extra corners of almost 180°, and three such points alone give a sliver that crops everything away. | Leave such corners out. Without a real region there is no crop. | `convexhull-js` |
| **New.** With four or more crop points along one side, the last one can be left out, and part of the region is lost. | Keep it. | `convexhull-js` |
| **New.** Crop points belong to tiles, and one crop goes for the whole canvas. So it changes when a tile is broken off, and cuts off a group that is moved out of it. | Each group has a crop of its own, which stays in its place there. | `cropModel.js` |
| **New.** A crop can cut out a piece that crosses no other strip, so nothing holds it. | It is no strip. | `crop-clicks`, `paint-crop` |
| **New.** A crop line can leave less than 4 px of paper behind the last slit of a strip. | Extend the strip there, as at a crossing on the crop line. | `crop-clicks` |

### Colors

| Today | New behaviour | Where |
|---|---|---|
| When a crop line cuts one strand into two strips, the strand remembers only the last one. On the next trace colors move, spread or vanish. | A strip takes the color that was on most of its length, and the earlier color if two are equal, see `paint-rules.md`. The design remembers which part of a cut strand was painted. | `traceModel.js:288`, `paint-crop` |
| Confirming the pattern editor drops the color of every strip that only crosses edited tiles, even if nothing changed. | Nothing changes if the motif didn't. Otherwise a color follows a strand to the new one between the same two edges. | `controller.js:522`, `paint-edit` |
| Recoloring a group to another group's color leaves two groups with the same color. | Merge them. | `traceModel.js:1249` |
| **New.** Opening strip view with a crop takes the color off all strips outside it, which shows once the crop is removed. | They keep it. `settleColors` keeps what a crop hides next to what can be seen. | `controller.js:1059`, `paint-crop` |

### Motifs and inference

| Today | New behaviour | Where |
|---|---|---|
| Inference copies the neighbour's angle and position without mirroring them, which only works for motifs symmetric about the middle of an edge. | Mirror them. | `controller.js:710`, `infer` |
| Two rays that can't be paired make Infer stop halfway through the tiles. | Leave that tile empty, report it and go on. | `patternModel.js:434` |
| **New.** If one strand too many leans to one side, Infer tries every combination before it gives up. That takes 8 seconds for a tile with 16 sides and minutes for one with 18, with the page frozen. | Count the strands on either side first. | `patternModel.js:434` |
| **New.** Angles at an edge are rounded, so parallel strands from two neighbours seem to meet, 100,000 px away or more. Infer pairs them, and the strip gets that long. It happens with the triangles of Royalty and the decagons of `starter/10filler`, for example. | Treat them as not meeting. | `patternModel.js:372` |
| Extended Rosette throws and Hankin draws nothing at some values their own sliders allow. | Draw nothing. The interface has to say why. | `patternModel.js:377`, `706`, `motifs-regular` |
| **New.** If a ray of a Hankin motif leads exactly to where another one starts, a rounding error decides whether they meet. If not, the whole tile stays empty. A triangle with sides of 1, φ and φ does that at 36 degrees. | They meet. The strand then bends right at the edge: it ends at the angle of its own ray, so a strip goes on in the same strand of the next tile as if φ had been typed as 1.618, and it has a crease there. The same goes for mirrored strands of Custom motifs and for inferred ones. No recorded design changes, but tiles with exact shapes hit this all the time. | `patternModel.js:372`, `motifs-hankin` |
| Mirrored rays that are parallel meet about 10^17 px away. | Treat them as not meeting. | `patternModel.js:290` |
| **New.** Infer goes by rounded angles, so a ray can miss the start of another one, mostly by less than 0.1 px. If it passes behind it, the tile stays empty. | They meet, as in Hankin motifs, if it is less than 0.5 px. No recorded design changes. | `patternModel.js:434` |
| **New.** With the depth at its limit, the last bit of the browser's sine decides whether a Rosette or Extended Rosette is drawn one step lower. So a design can look different in another browser, and then its colors are lost too. | Draw what Chrome draws, in every browser. The limit has an exact formula, but Chrome's choice at whole numbers follows no rule, so there is a small table (`motifs-depth-limits`). | `patternModel.js:654`, `706` |
| **New.** After a motif changes, inferred strands on the tiles next to it still continue the old one. The same goes for a join and a break. | They are worked out from the tiles next to them each time and never stored, so there is no Infer button either. | `controller.js:522` |
| **New.** Inferred strands can leave their tile or lie on each other. Then strips can't take turns between over and under. | An inferred tile is either complete or empty, and says why. | `patternModel.js:434`, `infer` |
| **New.** What an inferred tile gets can depend on the one next to it that was inferred before. | Only neighbors that aren't inferred count. No recorded design changes. | `controller.js:710` |
| **New.** Version 0.3 forgets which strands inferring gave, so a saved design opens with empty tiles. | They are filled when it opens. `old/bourgoin31_infer` has 31 strips then instead of 66. | `serializeModel.js` |
| Only corners are checked for leaving the tile, so a straight strand across the notch of a concave tile passes. | Check the segments too. | `patternModel.js:549` |

### Joining

| Today | New behaviour | Where |
|---|---|---|
| An edge that is already joined can be joined again. The old partner keeps pointing to it, strip view stops opening, and the broken link is saved. With Planar on, the tiles are stacked on top of each other. | Refuse. An edge has at most one partner. | `assembleModel.js:236`, `244`, `non-planar` |
| **New.** Where tiles overlap, a click can join another pair of edges than the clicked one. | Join the clicked pair first. | `assembleModel.js:236` |
| **New.** With Planar off, joining two groups makes one of them, although they stay apart. After that they can't be moved or joined on their own, and breaking an edge can cut out whole tiles. | Edges that are glued where they are only link the two groups. Breaking that link moves nothing. | `assembleModel.js:244`, `non-planar` |
| Breaking a join between two edges of the same tile throws and loses that tile's other joins. | Remove just that join. | `assembleModel.js:49` |
| With Planar off, edges of very different length can be joined inside a group. | Same length rule everywhere. Files that already contain such a join still open. | `assembleModel.js:137` |
| How far a copy lands from the original depends on the zoom level, and two copies land in the same place. | 10 px right and 25 px down, and on from there while a tile would land on another. | `model.js:128` |

### Optimizer

| Today | New behaviour | Where |
|---|---|---|
| A step that leaves a motif without strands is accepted. The run then never ends and the tile stays empty. | Refuse the step, like any other that changes the crossings. | `optimizeModel.js:666` |
| **New.** The check for changed crossings goes by strand number only. A Hankin motif can renumber its strands without any other change, and the run then measures another strand than the one picked. | Follow each strand by the edges it connects. Refuse the step only if a strand connects other edges, or its corners and crossings change order. Two crossings that change places count too, so a picked segment always ends at the same strands. | `optimizeModel.js:665` |
| **New.** The design keeps the last try, not the best one. Some runs end worse than they started, and one that can't improve anything still moves something by 0.0001. | Keep the best try, or the design as it was. Start again from the best try as long as that helps, and stop after 2,000 tries. | `nlp.js:138`, `optimizeModel.js:672` |
| **New.** Bisect scores 10^10 if its segments don't cross, the same as a refused step. Refused steps then look better than the start. | A refused step is worse than any other. If the segments don't cross to begin with, say so and don't start. | `optimizeModel.js:352`, `682` |
| **New.** If both halves of a mirrored strand lie on one line, they meet without a corner. Past the middle, the wrong control points are offered then. | Count corners from both ends of the strand. | `optimizeModel.js:105` |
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
- Raising the number of control points by more than one puts the new ones on top of each other. `withControlPointCount` in the core already spreads them out.
- Custom and "Add new pattern" put their first control point at a fixed place on the tile, which only suits a tile whose first edge is at the bottom (`patternModel.js:873`). On nearly every tile that isn't regular, the strands leave the tile. The new app keeps that place if it fits, and otherwise looks for one that does.
- "Add new pattern" labels the new one `mirrorNoCrop` but draws it as `mirrorCrop`, until the first edit (`controller.js:540`).

**Strips and export**
- A reopened painted design can't be saved until strip view has been opened (`serializeModel.js:191`).
- The outline switch is ignored after a trace (`traceModel.js:1133`).
- The sizes in the cutting dialog are out of date after moving the extension slider, and cover all strips instead of the color being downloaded.
- Mistakes in typed JSON strips give no message, and negative lengths are accepted.
- Where cropping removes every other strand at a tile edge, a strip can end with a slit that nothing goes into. Harmless. About half of all random crops have one, no saved design does.
- Outlines of 1,160 tiles take 0.4 s. A smaller unit for Clipper would help with small designs, not with large ones.

**Opening files**
- After opening a file with an empty palette, every new tile gets the same id (`serializeModel.js:156`). From reading only.

**Optimizer**
- About 1.5% of random runs end with a strand up to 2 px outside its tile. Say so, because the pattern editor would refuse such a motif.
- All constraints of one type share one target value (`optimizeModel.js:213`).
- A constraint that fails while being added stays in the list.
- Picking a straight Star or Hankin strand throws (`optimizeModel.js:117`).
- Some Hankin motifs can't be improved at all, because strands meet exactly at their current angle and every step rearranges them (7 of 190 in the corpus). Say that nothing better was found.

## Keep on purpose

- **The drawn depth is rounded down, and rounding errors decide it at the default angle.** A 12-sided Rosette at 15° draws depth 5 when 6 is chosen (`patternModel.js:654`). Changing this would change how saved designs look. What Chrome draws is the reference, see "Motifs and inference".
- **Mirrored rays count as collinear with a tolerance of 1, not the 0.01 in the config,** because the code reads a name that doesn't exist (`patternModel.js:290`). Same reason.
- **Ray pairs that were tried and dropped are not offered again** when Hankin and Infer look for another solution (`patternModel.js:434`). Offering them again changes which strands are drawn.
- **Infer only pairs rays that lean to opposite sides of their edges.** So it never continues a strand straight through a tile, and the tile stays empty. Hankin uses the same rule. Lifting it for Infer would help with asymmetric motifs, but it is a new feature.
- **Extended Rosette on a triangle** draws strands that return to the edge they started from. Chrome draws them today.
- **Edges count as touching if their ends are less than 1 px apart along both axes of the group.** Between 1 and 1.4 px it depends on how the group's axes lie, and exact groups have theirs in another direction. Measuring along and across the edge instead would settle it, but `old/irregular_v02` then gets two other joins when it is rebuilt. No other recorded design is affected.
- **Breaking an edge splits the group in two** and often removes more joins than the clicked one. The rule in `breakEdge.ts` matched all 292 recorded breaks. New in phase 3: a half with exact shapes gets exact positions again if it fits together, even if the whole group was measured. That can move its tiles against each other by a quarter of a pixel at most, as when opening an old file.
- **Three strands through one point give two slits in the same place.** Paper can't do this: the strip falls apart. The slits stay where they are, and the cutting template warns and marks them if there is less than 0.5 mm between them. A loop never starts between two such slits. The list of over/under conflicts doesn't cover it.

## Left out on purpose

- **Zooming and panning the drawing in the pattern editor.** It always fits the tile now, and the arrow keys move a control point by 0.5 px.
- **Turning a tile in the palette.** New tiles stand upright, and are turned on the canvas.

## What files can contain

- Version 0.2 was written in November and December 2015, sometimes with the ending `.wlpr`. Placed tiles have no crossings, so the legacy app can't open strip view for most of these files. They have no painted strips.
- A version 0.2 palette can lack definitions that placed tiles use. Take the shape from the tile. In version 0.3 the shape is lost.
- A group's position can be `null`.
- `colorMap` can hold `null` entries and strips with nothing left in them.
- `symmetrySpec` can disagree with `isSymmetric` and `isCropped`. The last two decide what is drawn.
- Motif values can lie outside their slider's range.
- Crop points can be out of date if the design was moved after cropping. In one real file they are 166 px off.
- People typed rounded sizes, such as 1.62 for φ. The last side of a tile closes it, so it takes up what all others are off, and so do the angles at both of its ends: with 1.73 for √3 they can be off by 0.6 degrees. All other sides and angles are as they were typed. No design at hand has sizes with only 2 decimals, but `recognize` expects them.
- A palette tile has its own stored rotation, and new copies start with it. 84 of 807 definitions are turned like this.
- The color names can differ from the swatches: four gallery files call #9C26B0 "Purple", and today's Purple is #9C27B0.
