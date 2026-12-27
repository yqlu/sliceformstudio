# The editor

How the editor behaves and why, and how its code is put together. The rules below were agreed on with the owner of the project. A new feature should follow them, and a change to one of them is a decision of its own and not a side effect.

Other documents go deeper: `strip-drawing.md` for how strips are drawn, `paint-rules.md` for the colors of strips, `file-format.md` for what a design is made of, and `exact-positions.md` for how tiles know their places.

## Rules for people's eyes and hands

### Colors have a meaning

- **Blue** is what is selected, what can be grabbed or joined, and main actions. Nothing else is blue.
- **What the pointer is on** is gray in lists and bars. On the canvas, a group gets a dark outline, and a corner or a free edge turns blue, because it can be grabbed.
- **Green** edges are joined.
- **Red** is what a click or “Break” would break, and what is wrong.
- **Yellow** tiles are inferred. They have no motif that all copies share, so they shouldn't look like those that have one. It is the light yellow of the app from 2017, and a dark one in dark mode. When other tiles turn blue because they are selected, these turn a stronger yellow, as they did then: blue on yellow would be a dirty green. The outline and the handles of the group are blue for all of its tiles.
- A motif looks the same everywhere: in the palette, on the canvas, in the panel, in previews and in every tool. Edges of tiles stand out and lie in front, and strands are lighter.
- Strips are paper, so they have exactly the color that someone picked, in light and in dark mode. In dark mode, a strip that is about as dark as the canvas gets a light outline. That depends on its own color only, not on what is next to it. Light mode has no such rule.
- Pictures that are saved and cutting templates don't depend on the mode.

### What covers what

1. There is one order, that of the lists in the design. A later group covers an earlier one, and a later tile covers an earlier one in its group. Drawing, highlights, clicks, pictures and files all follow it.
2. What someone presses comes to the front at once and stays there. That is no undo step, and doesn't count as unsaved.
3. What is new comes to the front: tiles that are added or copied, a group that was just joined, and the smaller part of one that was broken.
4. Marks belong to their tile. Whatever covers the tile covers its marks too. Only the lines and points of "Adjust lines" lie above all tiles.

### Pointing says what a press is about

- Moving, turning and selecting are about a group. So the whole group gets an outline wherever the pointer is on it. A press selects it, and it looks the same during the drag and after it.
- Dragging by a free edge is about that edge. It selects nothing, and until it is let go, blue edges are only those that it can be joined to.
- Corners, free edges and joins add a mark of their own.
- Nothing is marked that nothing happens to.
- A finger can't hover and covers what it points at. So what hovering shows has to be found out in another way with fingers, for example by a first touch that selects something and a button for what to do with it.

### Four kinds of drag, which look different

| From | What it does | What shows it |
|---|---|---|
| The background | Moves the view. The design doesn't change | Cursor |
| A corner | Turns the group | A cursor of its own |
| The inside of a tile, or a joined edge | Moves the group | The group is selected |
| A free edge | Moves the group, to join it | The edge stays marked, and the one that it would be joined to lights up in reach |

### Joining and breaking

- The group of the edge that was picked first goes to the other one. With "Join edges without moving tiles", nothing moves, and the edges are only linked.
- Two edges can be joined if they are equally long and no tile of one group would then overlap a tile of the other. Only such edges are marked, and a click on another one says why it can't be joined. Tiles overlap if a point of one is more than 1 px inside the other. What overlaps within a group already doesn't matter, and neither do other groups.
- Overlaps are only looked for between exact groups. In measured ones, rounding errors add up to several px, and nobody could tell them from an overlap. There, only the length counts.
- "Let tiles overlap" turns that off, for tilings that wind around more than once. "Join edges without moving tiles" never asks, because where linked tiles lie means nothing.
- Edges are marked at once. Only between groups with extremely long outlines, they come bit by bit, the nearest ones first. A click or a drop never waits for that: whether two edges can be joined is known right away.
- Tiles that snap together or apart move there in 250 ms. The design changes at once, and only the drawing is behind. So another press, undo or any other change ends the motion.
- Nothing moves like that for undo, for links, or if the system asks for less motion.
- A new join under the mouse stays green for 500 ms and counts as a part of its tile, because a click in that time is the second half of a double click. After that it is a join like any other, also if the mouse hasn't moved: it turns red, and a click does something to it. If the mouse leaves it and comes back, that is so at once. A click does what the marks say, however soon it comes after another one.

### Filling gaps

A tile that fills a gap has its sides and angles from the tiles around it, so nobody has to type them.

1. A **gap** is an area that the tiles of one group enclose completely. Its sides are their free edges, and its corners are theirs. Where several groups lie next to each other is a matter of the hand, so they never enclose one together.
2. It is no gap if a tile of the group covers a part of it, if one of its edges is linked, or if a side of it is only a part of an edge. Between tiles with rounded sizes, it can also be that they are more than a pixel off. No tile could be joined to all sides there.
3. A gap of an exact group has an exact shape, and filling it leaves the group exact, in the same ring. Its lengths are those of edges that are there, and its angles are what is left of a full turn.
4. Pointing at a gap marks it, and a click selects it. That adds nothing yet. The bar at the bottom fills it, or all gaps of the group with the same shape at once, which are marked too. Turned ones have the same shape, and mirrored ones don't, because a tile can't be flipped.
5. If the palette has a tile of that shape, that one is used, and of several the last one. Otherwise a new one comes to the palette, without a motif. Either way it is selected there afterwards.

### Taking tiles apart

A click selects what it is on, and a joined edge is no exception. It only does more if there is nothing to choose. **Edges say where to cut, and tiles say what comes off.**

1. If the edges that two tiles share are all that holds them together, there is only one way to take them apart, and a click on such an edge does it. So it is for two tiles that were just joined, and for a link, which just goes. In finished designs, nearly no edge is like that.
2. A click on any other joined edge selects it, and suggests a **seam** through it. Nothing breaks by that. Now edges and tiles of the group can be picked, and another click on one lets go of it. Edges and tiles don't mix: the first one of the other kind begins again. Whoever lets go of the last one ends it, and so does Escape or a click on anything else.
3. **Tiles that are picked come off**, along the border around all of them. Nothing about that is a guess.
4. **Along edges**, the seam runs through all that are picked. If they separate the tiles by themselves, it has no others. Otherwise the app suggests the rest: the shortest way from one picked edge to the next, and of several that are equally short the straightest. At both ends it goes straight on, in the direction of the last edge, to the outline of the group. A gap on the way costs nothing.
5. **A seam can also be a loop.** From three edges on, it closes by itself if the way back is shorter than both ends together, and not longer than what is there between the picked edges. That is a guess, and not always right. So whenever both are possible, the bar has a button for the other one. What someone has chosen there holds until the seam is gone.
6. Which edge comes after which depends on where they are: a new one goes where it makes the way between the picked ones the least longer. If the seam would have to cross itself to get to an edge, that one has a branch, with the shortest way from both of its ends to the seam or the outline. Then there are more than two parts.
7. **Solid is what someone picked, and dashed is what the app suggests,** also between two picked edges, because the next one can change that. While the pointer is on an edge or a tile, all of this looks as it will after a click, and the line above the bar says how many tiles each part would have. What was just clicked is an exception: until the pointer has been somewhere else, the marks show what is picked, and not what one more click would take away.
8. "Break" splits the group at all red edges at once, in one undo step. Every red edge has another part on each side. The largest part keeps its place in the order, and the smallest one comes to the front. The rest can fall apart as well, and the bar says so beforehand.
9. Links are no part of a seam. They stay.
10. "Detach this tile" in the bar takes off the tile that was clicked, without a seam.
11. Mouse and fingers do the same. A finger can't hover, but it sees the seam before anything breaks.

**Why a cut straight across is suggested first, and not the smallest piece:** the two were compared in a simulation on 167 designs, with someone who always picks the best edge. For pieces of two or three tiles, it makes no difference. For a single one, "Detach this tile" is as quick. But a cut across takes one edge like this instead of two. And however wrong the first suggestion is, any number of tiles comes off with one click on each of them.

### Other things that hold everywhere

- One action is one undo step, also if it takes several commands. A drag is one step when it ends, and so are quick repeats of the same key.
- Whatever can be done with a mouse can be done with a keyboard and with fingers.
- Everything that a click does something to has the hand as its cursor, by one rule in `theme.css`. On the canvas, the cursor says what a press would do.
- A tile with a mirror axis stands upright in the palette and when it comes to the canvas. Tiles that are placed already are never turned.
- A design opens with all of it in view. The view in a file was made for another window.
- A crop stays where it is when tiles come or go.
- Painting is a plan for real paper. A strip is one piece of paper and has one color from end to end.
- A color that has a name is called by it everywhere, also in the picker while someone only points at it. All others are called by their code.
- An error message says what to do about it. A message that something wasn't done goes away with the next thing that is.
- How much room a part has depends on what it is in and not on the window, because a panel can take some of it. So ask the container (`@container`, and `roomy` in `theme.css`). In a low window, everything can still be reached.
- Changes in a panel that aren't applied yet: what the canvas shows is what counts. Saving, opening the panel of something else and going to strips apply them. Closing the panel drops them, but offers to bring them back.
- Work isn't lost without a question. A copy of the design is kept in the browser while someone works.

### Which features exclude each other

- A crop that is on, and edges that are linked without lying on each other, exclude each other within a group. A crop that is off is no problem.
- Where linked tiles lie on the canvas means nothing. A link only says that two edges are one edge on paper. So compare places and angles at the edge, as tracing does, and never on the canvas. Strips, over and under, paint, inferred tiles and copies go on over links. Moving, turning, breaking and cropping are about one group.
- An inferred tile has no motif of its own. Its strands follow from the tiles next to it, so two copies of it can have different strands, and they change with every edit around them.
- Constraints in "Adjust lines", which the code calls relations, aren't part of the design. They last until another design is opened, and undo doesn't touch them.
- Strips from typed lengths are a page of their own (`strips.html`) and have nothing to do with tiles.

## How the code is put together

### The core

`src/core` knows everything about tiles, motifs and strips, and nothing about browsers. The compiler sees to that: it has its own `tsconfig.json` without the DOM.

- `Design` (`model/design.ts`) is all that someone has made: plain, read-only JSON. Strands, crossings, strips and outlines are never stored. Pure functions work them out.
- Every change is a `Command` (`commands/command.ts`) that makes a new design from an old one and shares what stays the same.
- What can go wrong because of a person is a value, `Result`, and not an exception. The editor finds the words.
- Coordinates carry their space, such as `Point<'tile'>` or `Affine<'group', 'canvas'>`. Mixing those up doesn't compile.
- Regular and exact tiles lie at exact places, in whole numbers (`exact/`). Joining and closing them needs no tolerance. Strands, strips and crops are in floating point, and so are measured groups: those of old files with rounded places, tiles without an exact shape, and joins that can't be exact. The tolerances for all of that are in `tolerances.ts`.
- `DesignIndex` answers questions about one design, such as what is joined to an edge.
- `validateDesign` checks what types can't, for every file that is opened.
- A tile's shape never limits its custom motif. That a tile is regular counts for its place, and for offering Star, Rosette and Extended Rosette.

### The store

There is one store, in `src/editor/store`.

- The design only changes through `run(command)`. It makes the undo step, and says why if a command is refused. Changes with the same `StepName` right after each other are one step. The exceptions are undo, redo, opening a design, and `raise`, which brings a group to the front without an undo step.
- A panel that shows changes before they are applied sets a `Draft`. The canvas then shows the design with it. `motif/draft.ts` is the example.
- What is selected, the zoom and the open panel are state of the session and not of the design. So whatever is worked out from a design is still good after moving the view.

### Where to add something

| What | Where |
|---|---|
| A change to the design | A `Command` in `core/commands`, and a sentence for each error in `text/messages.ts` |
| A button with a shortcut | An `Action` in `actions`, in the list in `actions/all.ts`. It says in which modes it exists. Buttons for what is selected are in `frame/SelectionBar.tsx`. Keys are also written out in `frame/CanvasHints.tsx`, `canvas/Canvas.tsx` and `src/site/docs/KeyboardAndFingers.astro` |
| A tool on the canvas | A mode in `store/mode.ts` and a `CanvasTool` in `canvas/tools` |
| A panel or a dialog | A member of `Panel` or `Dialog` in `store/editorState.ts`, shown by `frame/SidePanel.tsx` or `frame/Dialogs.tsx` |
| A preset motif | `DrawnMotif` in `core/model/tile.ts`, its ranges and who gets it offered in `core/pattern/parameters.ts`, then wherever the compiler complains. The comment on `motifStrands` in `core/pattern/generate.ts` says what its strands must hold to. The compiler says nothing about `nameOf` in `core/optimize/follow.ts`, `leaving` in `core/optimize/repulsion.ts`, and the lists of motifs in `anyMotif.test.ts` and `bentAtEdge.test.ts`. It changes the file format |
| A new part of a design, next to `palette`, `groups`, `links`, `colors` and `settings` | `Design` and the schema, and then every place that compares two designs part by part. The compiler doesn't know those, so search `src` for `links`: they nearly all name it. If it is missing in `isSame` in `core/commands/execute.ts`, a command that changes only this part does nothing. If it is missing in `sameContent` in `store/editorState.ts`, the change isn't kept, and nobody is warned. It changes the file format |
| A setting that is saved | `StripSettings` in `core/model/design.ts`, its range in `core/model/settings.ts`, and the schema. It changes the file format |
| A color or a size | A name in `theme.css`, with a value for both modes. Components only use those names. Colors of paper are not among them, but in `tracing/swatches.ts` |
| Something that isn't there at first | `whenNeeded` in `loading`. It is loaded once the page is quiet, and says so if it can't be |

### The canvas

- It is SVG. Tiles, edges and corners are found by geometry (`canvas/targets.ts`) and not by events of single shapes.
- `canvas/PointerInput.ts` turns events into clicks and drags, and the tool of the mode says what they mean.
- During a gesture, only a finished layer moves. The design changes once, at the end. With 1,160 tiles this moves at 60 frames per second, and it should stay like that.
- `canvas/joinable.ts` finds the edges to mark, and `core/commands/wouldOverlap.ts` says whether tiles would overlap. It only looks at tiles along the outline of a group, finds those nearby in a grid, and works out each way that two shapes lie next to each other only once. With two groups of 1,160 tiles, that takes about 10 ms for all edges together.
- Tiles that overlap are drawn in layers (`drawing/layers.ts`), and marks are drawn with the layer of their tile (`canvas/LayerMarks.tsx`).
- `sceneOf` keeps what is where until the groups change. A new color makes a new design but no new scene.
- In styles, give every width in an SVG a unit. Firefox ignores `calc()` without one.

### Strips

`stripViewOf` in `tracing/stripView.ts` has all that strip view shows. Tracing is remembered as long as tiles, groups, links and the length of the extensions stay the same, so painting costs nothing. Every edit of a painted design ends with `settleColors` in the core, so commands don't have to know the paint rules. Only one that brings colors for new strands itself has to be in `NAMES_STRANDS` in `core/commands/execute.ts`.

### Adjusting lines

The search runs in a worker (`adjusting/worker.ts`). A run is about one design and one list of relations, and works out the whole list at once. Whatever changes either of them ends the run, and "Stop" changes nothing. One run for all relations meets more of them than one run for each.

Lines are measured as they are drawn. So everything but lengths is wrong between tiles that only a link connects, for example at the seam of `gallery/rampart`.

### Files and copies in the browser

- A file of today opens with `openCurrent`. The code for older ones is loaded apart from it.
- A copy that the browser keeps belongs to the tab that has claimed it (`files/claims.ts`). One that is open in any tab is never removed or overwritten.

## Browser tests

- Take `test` and the helpers from `tests/e2e/support`, also if you only want a screenshot. They turn motion off, fail on errors in the console, and get around what Playwright does wrong in an installed Firefox.
- Never read the screen right after an action. The canvas follows a frame later, colors fade in, and a dialog can be seen before it has the keyboard. Wait with `expect.poll` for what should be there, and not for a time.
- What is pressed comes to the front, so its group has another number after that.
- Fingers, high contrast and dropped files only work in Chromium. Skip those tests in Firefox, as the others do.
- See a new test fail without your change. Then run it with `--repeat-each=20` in both browsers.
- In a full run in Firefox, a test in `motion.spec.ts`, or the one that zooms the preview of a cutting template, can fail because the computer is busy. Run it alone a few times before you look for a cause.
