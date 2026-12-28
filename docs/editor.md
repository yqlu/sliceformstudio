# The editor

The rules that hold everywhere in the editor, and where its code is. The rules were agreed on with the owner of the project, so changing one is a decision of its own and not a side effect. Those for joining, gaps and taking tiles apart are in `tiles-and-groups.md`.

## Rules for people's eyes and hands

### Colors have a meaning

- **Blue** is what is selected, what can be grabbed or joined, and main actions. Nothing else is blue.
- **What the pointer is on** is gray in lists and bars. On the canvas, a group gets a dark outline, and a corner or a free edge turns blue, because it can be grabbed.
- **Green** edges are joined.
- **Red** is where a click or a button would break something, and what is wrong. A tile is never red.
- **Yellow** tiles are inferred. They have no motif that all copies share, so they shouldn't look like those that have one. Selected, they turn a stronger yellow and not blue.
- A motif looks the same everywhere: in the palette, on the canvas, in the panel, in previews and in every tool. Edges of tiles stand out and lie in front, and strands are lighter.
- Strips are paper, so they have exactly the color that someone picked, in light and in dark mode. Only the outline of dark ones differs. A downloaded picture looks like the canvas, in either mode, and an SVG has no background. Cutting templates don't depend on the mode at all.

### The top bar

1. New, Open, Save, undo, redo, Tiles, Strips and 3D, the name of the design and the ⋮ menu are always in sight, and each takes one click.
2. What else there is depends only on the width of the window. Each step adds something, and what isn't there yet is in the ⋮ menu.
3. The name of the design has room and never moves. `topBar.spec.ts` measures that, so run it if you add something to the bar.
4. "Save" is about the design that someone works on. "Export" is about pictures and models of it, and "Download" about cutting templates.

### What covers what

1. There is one order, that of the lists in the design. A later group covers an earlier one, and a later tile covers an earlier one in its group. Drawing, highlights, clicks, pictures and files all follow it.
2. What someone presses comes to the front at once and stays there. That is no undo step, and doesn't count as unsaved. What is new comes to the front too.
3. Marks belong to their tile. Whatever covers the tile covers its marks too. Only the lines and points of "Adjust lines" lie above all tiles.

### Pointing and dragging

- Pointing at something shows what a press there is about, and nothing is marked that nothing happens to. Moving, turning and selecting are about a group, so all of it gets an outline.
- A finger can't hover, and covers what it points at. So what hovering shows needs another way with fingers, for example a first touch that selects something and a button for what to do with it.
- On the way from one thing to the next, the mouse passes others. What somebody is working on may not disappear or change there.
- There are four kinds of drag, and they look different:

| From | What it does |
|---|---|
| The background | Moves the view. The design doesn't change |
| A corner | Turns the group |
| The inside of a tile, or a joined edge | Moves the group, which gets selected |
| A free edge | Moves the group, to join it. It selects nothing, and only edges that it can be joined to are blue |

### Everything else

- One action is one undo step, also if it takes several commands. A drag is one step when it ends, and so are quick repeats of the same key.
- Whatever can be done with a mouse can be done with a keyboard and with fingers.
- A second way to do a thing needs a reason. If it is better, it takes the place of the first one, and isn't put beside it.
- A key that is held changes a click only in the way that people know from other programs, such as Shift for one more.
- A text is only a button if it says what a click on it does, such as "Split into 12 and 7 tiles".
- An error message says what to do about it.
- Changes in a panel that aren't applied yet: what the canvas shows is what counts. So saving, opening the panel of something else and going to strips apply them. Closing the panel drops them, but offers to bring them back.
- Work isn't lost without a question.
- In a low window, everything can still be reached. How much room a part has depends on what it is in and not on the window, because a panel can take some of it. So ask the container (`@container`, and `roomy` in `theme.css`).

## The code

- `Design` in `src/core/model/design.ts` is all that someone has made. Strands, crossings, strips and outlines are never stored, because they follow from it.
- The design only changes through `run(command)` of the store in `src/editor/store`, which makes the undo step. The exceptions are undo, redo, opening a design, and `raise`, which brings a group to the front. What is selected, the zoom and the open panel belong to the session. So whatever is worked out from a design is still good after moving the view.
- An inferred tile has no motif of its own. Two copies of it can have different strands, and they change with every edit around them.
- Things on the canvas are found by where they are (`canvas/targets.ts`), and not by events of single shapes.
- During a gesture, only a finished layer moves (`canvas/liftGroup.ts`), and the design changes once, at the end. With 1,160 tiles this moves at 60 frames per second, and it should stay like that.

### Where to add something

| What | Where |
|---|---|
| A change to the design | A `Command` in `core/commands`, and a sentence for each error in `text/messages.ts` |
| A button with a shortcut | An `Action` in `actions`, in the list in `actions/all.ts`. It says in which modes it exists. Buttons for what is selected are in `frame/SelectionBar.tsx`. Keys are also written out in `frame/CanvasHints.tsx`, `canvas/Canvas.tsx` and `src/site/docs/KeyboardAndFingers.astro` |
| A tool on the canvas | A mode in `store/mode.ts` and a `CanvasTool` in `canvas/tools` |
| A panel or a dialog | A member of `Panel` or `Dialog` in `store/editorState.ts`. If it shows changes before they are applied, it sets a `Draft`, as in `motif/draft.ts` |
| A preset motif | `DrawnMotif` in `core/model/tile.ts`, its ranges and who gets it offered in `core/pattern/parameters.ts`, then wherever the compiler complains. It says nothing about `nameOf` in `core/optimize/follow.ts`, `leaving` in `core/optimize/repulsion.ts`, and the lists of motifs in `anyMotif.test.ts` and `bentAtEdge.test.ts`. The comment on `motifStrands` says what its strands must hold to. It changes the file format |
| A new part of a design, next to `palette`, `groups`, `links`, `colors` and `settings` | `Design` and the schema, and then every place that compares two designs part by part. The compiler doesn't know those, so search `src` for `links`: they nearly all name it. Without it in `isSame` in `core/commands/execute.ts`, a command that changes only this part does nothing. Without it in `sameContent` in `store/editorState.ts`, the change isn't kept, and nobody is warned. It changes the file format |
| A setting that is saved | `StripSettings` in `core/model/design.ts`, its range in `core/model/settings.ts`, and the schema. It changes the file format |
| A color or a size | A name in `theme.css`, with a value for both modes. Colors of paper are in `tracing/swatches.ts` |
| Something that isn't there at first | `whenNeeded` in `loading` |
