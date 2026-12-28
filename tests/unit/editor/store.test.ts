import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  defined,
  degrees,
  edgeIndex,
  groupId,
  hexColor,
  stripIndex,
  tileDefId,
  tileId,
} from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { openDesign } from '../../../src/core/file/openDesign.ts';
import { translation } from '../../../src/core/geometry/space.ts';
import { type ColorGroup, type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { DesignIndex, indexDesign } from '../../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../../src/core/model/shape.ts';
import type { Motif, TileDef } from '../../../src/core/model/tile.ts';
import { settleColors } from '../../../src/core/trace/settleColors.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import {
  type Draft,
  type EditorState,
  hasUnsavedChanges,
  isAtStart,
  type StepName,
  selectionOf,
  shownDesign,
} from '../../../src/editor/store/editorState.ts';
import { keepSelection, NOTHING, type Selection } from '../../../src/editor/store/mode.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { cropped } from '../../support/crops.ts';
import { galleryText } from '../../support/largeDesign.ts';
import { choice, commandFrom, EXACT_TILES } from '../../support/randomCommands.ts';

const SQUARE = defined(EXACT_TILES[1], 'square');
const TRIANGLE = defined(EXACT_TILES[0], 'triangle');
const WITH_TILES: Design = { ...EMPTY_DESIGN, palette: [SQUARE, TRIANGLE] };
const GIRIH = openExact('gallery/girih_ii');
const place = (def: TileDef, x = 0): Command => ({ kind: 'placeTile', def: def.id, at: translation(x, 0) });
const editor = (design = WITH_TILES) => {
  const store = createEditorStore(idSource('new'));
  store.getState().open(design, 'test');
  return { store, now: store.getState };
};
const group = (design: Design, at: number) => defined(design.groups.at(at), 'group');
const edge = (design: Design, at: number, number: number) => ({
  tile: defined(group(design, at).tiles[0], 'tile').id,
  edge: edgeIndex(number, 4),
});

describe('changing the design', () => {
  test('a command is one undo step', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().run(place(TRIANGLE));
    expect(now().design.groups).toHaveLength(2);
    const { design } = now();
    now().undo();
    expect(now().design.groups).toHaveLength(1);
    now().undo();
    expect(now().design).toEqual(WITH_TILES);
    now().redo();
    now().redo();
    expect(now().design).toEqual(design);
  });

  test('undo and redo do nothing when there is nothing left', () => {
    const { now } = editor();
    now().undo();
    now().redo();
    expect(now().design).toBe(WITH_TILES);
    expect(now().past).toEqual([]);
    expect(now().future).toEqual([]);
  });

  test('a new change takes the place of the undone ones', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().undo();
    now().run(place(TRIANGLE));
    expect(now().future).toEqual([]);
    now().redo();
    expect(group(now().design, 0).tiles[0]?.def).toBe(TRIANGLE.id);
  });

  test('several commands at once are one step', () => {
    const { now } = editor();
    now().run([place(SQUARE), place(TRIANGLE, 200)]);
    expect(now().design.groups).toHaveLength(2);
    now().undo();
    expect(now().design.groups).toHaveLength(0);
  });

  test('a refused command changes nothing and says why', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().undo();
    const before = now();
    const refused: Command = { kind: 'deleteTileDef', def: SQUARE.id };
    for (const commands of [
      [place(SQUARE), refused],
      [place(SQUARE), refused, place(SQUARE)],
    ]) {
      expect(now().run(commands).ok).toBe(false);
      expect(now()).toEqual({ ...before, notice: now().notice });
    }
    expect(now().notice).toMatchObject({ tone: 'error', text: expect.stringContaining('Delete its copies') });
  });

  test('the same error is said again if it happens again', () => {
    const { now } = editor();
    const refused: Command = { kind: 'breakEdge', edge: { tile: tileId('gone'), edge: edgeIndex(0, 4) } };
    now().run(refused);
    const first = now().notice;
    now().run(refused);
    expect(now().notice?.text).toBe(first?.text);
    expect(now().notice?.id).not.toBe(first?.id);
  });

  test('a message can offer something, and the next one doesn’t offer it again', () => {
    const { now } = editor();
    const action = { label: 'Join them', run: () => {} };
    now().say('Two edges are not joined.', 'info', action);
    expect(now().notice?.action).toBe(action);
    now().say('Saved.');
    expect(now().notice?.action).toBeUndefined();
  });

  test('a command that changes nothing is no step', () => {
    const { now } = editor();
    now().run({ kind: 'setMotifs', motifs: [{ def: SQUARE.id, motif: SQUARE.motif }] });
    expect(now().past).toEqual([]);
  });

  test('only the last 200 steps are kept', () => {
    const { now } = editor();
    for (let i = 0; i < 203; i++) now().run(place(SQUARE, i));
    expect(now().past).toHaveLength(200);
    for (let i = 0; i < 203; i++) now().undo();
    expect(now().design.groups).toHaveLength(3);
  });
});

describe('a message', () => {
  const refused = (now: ReturnType<typeof editor>['now']) =>
    now().run({ kind: 'deleteGroup', group: groupId('gone') });

  test('about something that wasn’t done goes away with the next thing that is', () => {
    const { now } = editor();
    const works = [
      () => now().run(place(SQUARE)),
      () => now().undo(),
      () => now().redo(),
      () => now().select({ kind: 'tileDef', def: SQUARE.id }),
      () => now().showPanel(null),
      () => now().setMode('strips'),
    ];
    for (const work of works) {
      refused(now);
      expect(now().notice?.tone).toBe('error');
      now().setView(translation(1, 1));
      expect(now().notice).not.toBeNull();
      work();
      expect(now().notice).toBeNull();
    }
  });

  test('about anything else stays, until another design is opened', () => {
    const { now } = editor();
    now().say('This can’t be kept', 'error');
    now().run(place(SQUARE));
    now().select(NOTHING);
    expect(now().notice?.text).toBe('This can’t be kept');
    now().open(WITH_TILES, 'other');
    expect(now().notice).toBeNull();
  });
});

describe('a draft', () => {
  const star: Motif = { kind: 'star', angle: degrees(60), depth: 1 };
  const draftOf = (motif: Motif): Draft => ({
    commands: [{ kind: 'setMotifs', motifs: [{ def: SQUARE.id, motif }] }],
    unsaved: [{ kind: 'setMotifs', motifs: [{ def: SQUARE.id, motif }] }],
    undo: null,
    redo: null,
    apply: () => true,
  });
  const shown = (state: EditorState) => shownDesign(state).palette[0]?.motif;

  test('is on top of the design, whatever happens to that', () => {
    const { now } = editor();
    now().setDraft(draftOf(star));
    expect(shown(now())).toEqual(star);
    expect(now().design).toBe(WITH_TILES);
    now().run(place(SQUARE));
    now().run({ kind: 'deleteTileDef', def: SQUARE.id });
    now().undo();
    now().redo();
    expect(shown(now())).toEqual(star);
    expect(shownDesign(now()).groups).toHaveLength(1);
    expect(now().design.palette).toBe(WITH_TILES.palette);
    now().setDraft(null);
    expect(now().preview).toBeNull();
  });

  test('that does nothing or can’t be done isn’t shown', () => {
    const { now } = editor();
    now().setDraft(draftOf(SQUARE.motif));
    expect(now().preview).toBeNull();
    now().setDraft({ ...draftOf(star), commands: [{ kind: 'deleteGroup', group: groupId('gone') }] });
    expect(now()).toMatchObject({ preview: null, notice: null });
  });

  test('has undo and redo for itself if it wants them', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    const done: string[] = [];
    const steps = { undo: () => void done.push('undo'), redo: () => void done.push('redo') };
    now().setDraft({ ...draftOf(star), ...steps });
    now().undo();
    now().redo();
    expect(done).toEqual(['undo', 'redo']);
    expect(now().design.groups).toHaveLength(1);
    now().setDraft(draftOf(star));
    now().undo();
    expect(now().design.groups).toHaveLength(0);
  });

  test('goes away with its design, and counts as not saved until then', () => {
    const { now } = editor();
    expect(hasUnsavedChanges(now())).toBe(false);
    now().setDraft(draftOf(star));
    expect(hasUnsavedChanges(now())).toBe(true);
    now().open(WITH_TILES, 'other');
    expect(now()).toMatchObject({ draft: null, preview: null });
    expect(hasUnsavedChanges(now())).toBe(false);
  });
});

describe('bringing a group to the front', () => {
  test('is no undo step, nothing to save, and leaves redo and the last step alone', () => {
    const { now } = editor();
    now().run([place(SQUARE), place(TRIANGLE, 100)]);
    now().markSaved();
    now().run(place(SQUARE, 200));
    now().undo();
    const [first, second] = now().design.groups;
    const { past, future } = now();
    now().raise(group(now().design, 0).id);
    expect(now().design.groups).toEqual([second, first]);
    expect(now()).toMatchObject({ past, future });
    expect(hasUnsavedChanges(now())).toBe(false);
    now().redo();
    expect(now().design.groups).toHaveLength(3);
    expect(hasUnsavedChanges(now())).toBe(true);
  });

  test('is shown at once while a panel has changes', () => {
    const { now } = editor();
    now().run([place(SQUARE), place(TRIANGLE, 100)]);
    const motif: Motif = { kind: 'star', angle: degrees(60), depth: 1 };
    const commands: readonly Command[] = [{ kind: 'setMotifs', motifs: [{ def: SQUARE.id, motif }] }];
    now().setDraft({ commands, unsaved: commands, undo: null, redo: null, apply: () => true });
    const { id } = group(now().design, 0);
    now().raise(id);
    expect(shownDesign(now()).groups.at(-1)?.id).toBe(id);
    expect(shownDesign(now()).palette[0]?.motif).toEqual(motif);
  });
});

test('the view is no part of the design, and undo leaves it alone', () => {
  const { now } = editor();
  now().run(place(SQUARE));
  const { design } = now();
  const view = translation<'canvas', 'screen'>(30, 40);
  now().setView(view);
  expect(now().design).toBe(design);
  now().undo();
  now().redo();
  expect(now()).toMatchObject({ design, view });
});

describe('the selection', () => {
  const select = (now: ReturnType<typeof editor>['now'], selection: Selection) => {
    now().select(selection);
    expect(selectionOf(now())).toEqual(selection);
  };

  test('goes when its group is deleted, also by undo', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    select(now, { kind: 'group', group: group(now().design, 0).id });
    now().undo();
    expect(selectionOf(now())).toEqual(NOTHING);
    now().redo();
    select(now, { kind: 'group', group: group(now().design, 0).id });
    now().run({ kind: 'clearCanvas' });
    expect(selectionOf(now())).toEqual(NOTHING);
  });

  test('stays when something else changes', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    const selection: Selection = { kind: 'group', group: group(now().design, 0).id };
    select(now, selection);
    const before = selectionOf(now());
    now().run(place(TRIANGLE, 300));
    now().undo();
    expect(selectionOf(now())).toBe(before);
  });

  test('can be set by a change, for something that is new', () => {
    const { now } = editor();
    now().run(place(SQUARE), (changed) => ({ kind: 'group', group: group(changed, -1).id }));
    expect(selectionOf(now())).toEqual({ kind: 'group', group: group(now().design, 0).id });
  });

  test('an edge is no longer selected once it is joined', () => {
    const { now } = editor();
    now().run([place(SQUARE), place(SQUARE, 200)]);
    const [fixed, moving] = [edge(now().design, 0, 0), edge(now().design, 1, 2)];
    select(now, { kind: 'edge', edge: fixed });
    now().run({ kind: 'joinEdges', fixed, moving });
    expect(now().design.groups).toHaveLength(1);
    expect(selectionOf(now())).toEqual(NOTHING);
    // Undo breaks the join, so the edge can be selected. Redo joins it again.
    now().undo();
    select(now, { kind: 'edge', edge: fixed });
    now().redo();
    expect(selectionOf(now())).toEqual(NOTHING);
  });

  test('of a tile definition or its edge goes with the definition', () => {
    const { now } = editor();
    for (const selection of [
      { kind: 'tileDef', def: TRIANGLE.id },
      { kind: 'paletteEdge', def: TRIANGLE.id, edge: edgeIndex(1, 3) },
    ] as const) {
      select(now, selection);
      now().run({ kind: 'deleteTileDef', def: TRIANGLE.id });
      expect(selectionOf(now())).toEqual(NOTHING);
      now().undo();
    }
  });

  test('of a clicked tile goes when that tile leaves the group, and that of a join when it breaks', () => {
    const { now } = editor();
    now().run([place(SQUARE), place(SQUARE, 100)]);
    const [fixed, moving] = [edge(now().design, 0, 1), edge(now().design, 1, 3)];
    now().run({ kind: 'joinEdges', fixed, moving });
    const { id } = group(now().design, 0);
    // One of the two halves gets a new name, and it isn't said which one.
    for (const { tile } of [fixed, moving]) {
      now().select({ kind: 'group', group: id, tiles: [tile] });
      now().run({ kind: 'breakEdge', edge: fixed });
      const stayed = group(now().design, 0).tiles.some((other) => other.id === tile);
      expect(selectionOf(now())).toEqual(stayed ? { kind: 'group', group: id, tiles: [tile] } : NOTHING);
      now().undo();
    }
    now().select({
      kind: 'seam',
      group: defined(now().design.groups[0], 'group').id,
      cut: { edges: [moving] },
    });
    now().run({ kind: 'breakEdge', edge: fixed });
    expect(selectionOf(now())).toEqual(NOTHING);
    // Where the keyboard wants to join an edge to has to be there too.
    now().select({ kind: 'edge', edge: fixed, onto: moving });
    now().setView(translation(1, 1));
    expect(selectionOf(now()).kind).toBe('edge');
    const other = now().design.groups.find(({ tiles }) => tiles.some((tile) => tile.id === moving.tile));
    now().run({ kind: 'deleteGroup', group: defined(other, 'group').id });
    expect(selectionOf(now())).toEqual(NOTHING);
  });

  test('can’t point at something that doesn’t exist', () => {
    const { now } = editor();
    now().run(place(TRIANGLE));
    for (const selection of [
      { kind: 'group', group: groupId('gone') },
      { kind: 'tileDef', def: tileDefId('gone') },
      { kind: 'paletteEdge', def: TRIANGLE.id, edge: edgeIndex(3, 4) },
      { kind: 'edge', edge: edge(now().design, 0, 3) },
      { kind: 'edge', edge: { tile: tileId('gone'), edge: edgeIndex(0, 4) } },
    ] as const) {
      now().select(selection);
      expect(selectionOf(now())).toEqual(NOTHING);
    }
  });
});

describe('opening and saving', () => {
  test('another design starts without history, selection, dialog or panel', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().select({ kind: 'group', group: group(now().design, 0).id });
    now().showDialog({ kind: 'newTile' });
    now().showPanel({ kind: 'motif', def: SQUARE.id });
    const { opened } = now();
    now().open({ ...WITH_TILES }, 'other');
    expect(now()).toMatchObject({
      past: [],
      future: [],
      dialog: null,
      panel: null,
      fileName: 'other',
      opened: opened + 1,
    });
    expect(selectionOf(now())).toEqual(NOTHING);
  });

  test('another design starts with its own first color, or with red', () => {
    const { now } = editor();
    const red = now().brush;
    const painted = settleColors(openExact('gallery/festival_colored'));
    const first = defined(painted.colors[0], 'color');
    now().setBrush(defined(hexColor('#9C27B0'), 'color'));
    now().open(painted, 'painted');
    expect(now().brush).toBe(first.color);
    now().open(WITH_TILES, 'not painted');
    expect(now().brush).toBe(red);

    // One that is only where a crop hides it isn't listed.
    const tilesIn = ({ strips }: ColorGroup) => new Set(strips.flat().map(({ tile }) => tile));
    const tiles = painted.colors.flatMap((color) => [...tilesIn(color)]);
    const tile = defined(
      tiles.find((id) => !tilesIn(first).has(id)),
      'tile without the first color',
    );
    const corners = shapeVertices(indexDesign(painted).tile(tile).def.shape);
    const spots = corners.map((_, vertex) => ({ kind: 'vertex', tile, vertex }) as const);
    now().open(settleColors(cropped(painted, spots)), 'cropped');
    expect(now().design.colors[0]?.color).toBe(first.color);
    expect(now().brush).toBe(painted.colors.find((color) => tilesIn(color).has(tile))?.color);
  });

  test('knows whether something changed since', () => {
    const { now } = editor();
    expect(hasUnsavedChanges(now())).toBe(false);
    now().run(place(SQUARE));
    expect(hasUnsavedChanges(now())).toBe(true);
    now().undo();
    expect(hasUnsavedChanges(now())).toBe(false);
    now().redo();
    now().markSaved();
    expect(hasUnsavedChanges(now())).toBe(false);
    now().undo();
    expect(hasUnsavedChanges(now())).toBe(true);
  });

  test('a design that was changed before it was kept in the browser isn’t in a file yet', () => {
    const { now } = editor();
    now().open(WITH_TILES, 'star', { keptAs: 'a', isSaved: false });
    expect(now()).toMatchObject({ keptAs: 'a', fileName: 'star' });
    expect(hasUnsavedChanges(now())).toBe(true);
    now().open(WITH_TILES, 'star', { keptAs: 'a', isSaved: true });
    expect(hasUnsavedChanges(now())).toBe(false);
    now().open(WITH_TILES, 'star');
    expect(now().keptAs).toBeNull();
  });

  test('another name is no change to the design', () => {
    const { now } = editor();
    now().rename('moon');
    expect(now()).toMatchObject({ fileName: 'moon', past: [] });
    expect(hasUnsavedChanges(now())).toBe(false);
  });

  test('ways to start are offered until there is something', () => {
    const { getState: now } = createEditorStore(idSource('new'));
    expect(isAtStart(now())).toBe(true);
    now().setOpening('star');
    expect(isAtStart(now())).toBe(false);
    now().setOpening(null);
    now().run({ kind: 'addTileDef', def: SQUARE });
    expect(isAtStart(now())).toBe(false);
    now().undo();
    expect(isAtStart(now())).toBe(true);
    now().open(EMPTY_DESIGN, 'untitled');
    expect(isAtStart(now())).toBe(false);
  });

  test('switches start over', () => {
    const { now } = editor();
    now().setSwitch('linking', true);
    const rampart = openDesign(galleryText('rampart'), idSource());
    // It has links, but new edges snap until someone wants more of those.
    now().open(defined(rampart.ok ? rampart.value : null, 'Rampart'), 'rampart');
    expect(now().switches).toEqual({ linking: false, overlapping: false });
  });
});

describe('a step with a name', () => {
  const { now } = editor();
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const move = (x: number, step?: StepName) =>
    now().run(
      { kind: 'transformGroup', group: group(now().design, 0).id, toCanvas: translation(x, 0) },
      undefined,
      step,
    );

  test('goes on while nothing else happens', () => {
    now().run(place(SQUARE));
    const { design } = now();
    for (const x of [1, 2, 3]) move(x, 'move');
    expect(now().past).toHaveLength(2);
    now().setView(translation(5, 5));
    now().select({ kind: 'group', group: group(design, 0).id });
    move(4, 'move');
    expect(now().past).toHaveLength(2);
    now().undo();
    expect(now().design.groups).toBe(design.groups);
  });

  test('begins again after any other change, also after undo and redo', () => {
    now().redo();
    move(5, 'move');
    move(6, 'turn');
    move(7, 'move');
    move(8);
    move(9);
    expect(now().past).toHaveLength(7);
    now().undo();
    move(10, 'move');
    now().undo();
    move(11, 'move');
    expect(now().past).toHaveLength(7);
    expect(now().future).toEqual([]);
  });

  test('begins again after a change to a draft, but not whenever the draft follows the design', () => {
    const steps = now().past.length;
    const draft = { commands: [], unsaved: [], undo: null, redo: null, apply: () => true };
    move(12, 'move');
    now().setDraft(draft);
    move(13, 'move');
    expect(now().past).toHaveLength(steps);
    now().setDraft({ ...draft, undo: () => {} });
    move(14, 'move');
    expect(now().past).toHaveLength(steps + 1);
    now().setDraft(null);
  });

  test('begins again after a pause, but not while a key repeats', () => {
    vi.advanceTimersByTime(1000);
    const steps = now().past.length;
    move(20, 'move');
    for (let x = 21; x < 60; x++) {
      vi.advanceTimersByTime(500);
      move(x, 'move');
    }
    expect(now().past).toHaveLength(steps + 1);
    vi.advanceTimersByTime(1000);
    move(60, 'move');
    expect(now().past).toHaveLength(steps + 2);
  });

  test('goes on for as long as it takes if a symbol names it, but not after another change', () => {
    const steps = now().past.length;
    const occasion = Symbol('occasion');
    for (const x of [70, 71, 72]) {
      move(x, occasion);
      vi.advanceTimersByTime(60_000);
    }
    expect(now().past).toHaveLength(steps + 1);
    move(73, Symbol('occasion'));
    move(74, occasion);
    expect(now().past).toHaveLength(steps + 3);
  });

  test('ends when the design is saved, so that undo leads back to what the file has', () => {
    move(61, 'move');
    now().markSaved();
    move(62, 'move');
    expect(hasUnsavedChanges(now())).toBe(true);
    now().undo();
    expect(hasUnsavedChanges(now())).toBe(false);
  });
});

describe('a switch', () => {
  test('is up to the user, whatever joins the design has', () => {
    const { now } = editor();
    now().setSwitch('linking', true);
    now().run(place(SQUARE));
    const { design } = now();
    now().run({ kind: 'linkEdges', link: { a: edge(design, 0, 0), b: edge(design, 0, 2) } });
    expect(now().switches).toEqual({ linking: true, overlapping: false });
    now().setSwitch('linking', false);
    now().undo();
    now().redo();
    expect(now().switches).toEqual({ linking: false, overlapping: false });
    expect(now().notice).toBeNull();
  });
});

describe('the panel', () => {
  test('closes when its tile definition is gone', () => {
    const { now } = editor();
    now().showPanel({ kind: 'motif', def: TRIANGLE.id });
    now().run(place(SQUARE));
    expect(now().panel).not.toBeNull();
    now().run({ kind: 'deleteTileDef', def: TRIANGLE.id });
    expect(now().panel).toBeNull();
    now().showPanel({ kind: 'motif', def: TRIANGLE.id });
    expect(now().panel).toBeNull();
  });
});

test('any commands can be undone and done again, and the selection always points at something', async () => {
  await fc.assert(
    fc.property(fc.array(choice, { maxLength: 12, size: 'max' }), fc.nat(), (choices, pick) => {
      const { now } = editor({ ...EMPTY_DESIGN, palette: EXACT_TILES });
      const check = () => {
        expect(keepSelection(selectionOf(now()), now().design)).toBe(selectionOf(now()));
        const groups = now().design.groups;
        const next = groups[pick % Math.max(1, groups.length)];
        if (next) now().select({ kind: 'group', group: next.id });
      };
      const designs = [now().design];
      for (const made of choices) {
        const before = now().design;
        const result = now().run(commandFrom(before, made));
        if (!result.ok) expect(now().design).toBe(before);
        else if (now().design !== before) designs.push(now().design);
        check();
      }
      for (const design of designs.slice(0, -1).reverse()) {
        now().undo();
        expect(now().design).toBe(design);
        check();
      }
      for (const design of designs.slice(1)) {
        now().redo();
        expect(now().design).toBe(design);
        check();
      }
      expect(now().future).toEqual([]);
    }),
    { seed: 20150729, numRuns: 150 },
  );
});

test('undo steps are plain data and keep no index', () => {
  const { now } = editor();
  for (let i = 0; i < 20; i++) now().run(place(SQUARE, i * 100));
  const { past, design } = now();
  expect(JSON.parse(JSON.stringify(past))).toEqual(past);
  expect(past.some((step) => Object.values(step).some((part) => part instanceof DesignIndex))).toBe(false);
  // Only a few are kept in the core, so that of the first step was made anew.
  const first = indexDesign(defined(past[1], 'step'));
  for (const step of past) indexDesign(step);
  indexDesign(design);
  expect(indexDesign(defined(past[1], 'step'))).not.toBe(first);
});

describe('another mode', () => {
  test('starts without a selection or a panel, and tiles come back without them', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    const { id } = group(now().design, 0);
    now().select({ kind: 'group', group: id });
    now().showPanel({ kind: 'motif', def: SQUARE.id });
    now().setMode('strips');
    expect(now().mode).toEqual({ kind: 'strips', picked: null });
    expect(selectionOf(now())).toBe(NOTHING);
    expect(now().panel).toBeNull();
    now().setMode('tiles');
    expect(now().mode).toEqual({ kind: 'tiles', selection: NOTHING });
  });

  test('has no tiles to select', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().setMode('strips');
    now().select({ kind: 'group', group: group(now().design, 0).id });
    expect(selectionOf(now())).toBe(NOTHING);
    expect(now().mode).toEqual({ kind: 'strips', picked: null });
  });

  test('takes changes in a panel along, and waits if they can’t be applied', () => {
    const { now } = editor();
    const draft = (apply: () => boolean): Draft => ({
      commands: [],
      unsaved: [],
      undo: null,
      redo: null,
      apply,
    });
    now().setDraft(draft(() => false));
    now().setMode('strips');
    expect(now().mode.kind).toBe('tiles');
    const apply = vi.fn(() => true);
    now().setDraft(draft(apply));
    now().setMode('strips');
    expect(apply).toHaveBeenCalledOnce();
    expect(now().mode.kind).toBe('strips');
  });

  test('is left for a panel that is about a tile', () => {
    const { now } = editor();
    now().setMode('strips');
    now().showPanel(null);
    expect(now().mode.kind).toBe('strips');
    now().showPanel({ kind: 'motif', def: SQUARE.id });
    expect(now().mode.kind).toBe('tiles');
  });

  test('is shown by undo and redo if what they change can’t be seen on tiles', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().run({ kind: 'setSettings', settings: { thickness: 9 } });
    now().undo();
    expect(now().mode.kind).toBe('strips');
    now().undo();
    now().setMode('tiles');
    now().redo();
    expect(now().mode.kind).toBe('tiles');
    now().redo();
    expect(now().design.settings.thickness).toBe(9);
    expect(now().mode.kind).toBe('strips');
  });

  test('is left by undo and redo if what they change can’t be seen on strips', () => {
    const { now } = editor(GIRIH);
    now().run({ kind: 'addTileDef', def: SQUARE });
    for (const step of ['undo', 'redo'] as const) {
      now().setMode('strips');
      now()[step]();
      expect(now().mode.kind).toBe('tiles');
    }
    // Nobody sees a tile without a motif there.
    now().run(place(SQUARE));
    now().setMode('strips');
    now().undo();
    expect(now().mode.kind).toBe('tiles');
  });

  test('stays if undo and redo change the motif of its tiles', () => {
    const { now } = editor(GIRIH);
    const { def } = defined(GIRIH.groups[0]?.tiles[0], 'tile');
    now().run({ kind: 'setMotifs', motifs: [{ def, motif: { kind: 'none' } }] });
    now().setMode('strips');
    now().undo();
    expect(now().mode.kind).toBe('strips');
    now().redo();
    expect(now().mode.kind).toBe('strips');
  });

  test('stays in 3D for what can be seen on strips, and is left for tiles', () => {
    const { now } = editor(GIRIH);
    now().run({ kind: 'addTileDef', def: SQUARE });
    now().run({ kind: 'setSettings', settings: { stripHeight: 50 } });
    now().setMode('paper');
    expect(now().mode).toEqual({ kind: 'paper' });
    now().undo();
    expect(now().mode.kind).toBe('paper');
    now().undo();
    expect(now().mode.kind).toBe('tiles');
  });

  test('goes from 3D to the flat strips for what can only be seen on those', () => {
    const { now } = editor(GIRIH);
    now().run({ kind: 'setSettings', settings: { thickness: 9 } });
    now().run({ kind: 'setSettings', settings: { outline: !GIRIH.settings.outline } });
    now().run({ kind: 'setSettings', settings: { extension: 0.5 } });
    now().setMode('paper');
    now().undo();
    expect(now().mode.kind).toBe('paper');
    for (const step of ['undo', 'undo', 'redo', 'redo'] as const) {
      now().setMode('paper');
      now()[step]();
      expect(now().mode.kind).toBe('strips');
    }
  });

  test('begins with tiles for each design, unless it is asked for', () => {
    const { now } = editor();
    now().setMode('strips');
    now().open(WITH_TILES, 'other');
    expect(now().mode.kind).toBe('tiles');
    now().open(WITH_TILES, 'other', { mode: 'strips' });
    expect(now().mode.kind).toBe('strips');
  });

  test('keeps a picked strip until the tiles are others', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().setMode('strips');
    const picked = { group: group(now().design, 0).id, strip: stripIndex(0) };
    now().pickStrip(picked);
    now().run({ kind: 'setSettings', settings: { thickness: 9 } });
    expect(now().mode).toEqual({ kind: 'strips', picked });
    now().run(place(TRIANGLE));
    expect(now().mode).toEqual({ kind: 'strips', picked: null });
  });

  test('changes nothing if it is the same one', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().select({ kind: 'group', group: group(now().design, 0).id });
    const { mode } = now();
    now().setMode('tiles');
    expect(now().mode).toBe(mode);
  });
});

describe('a tool', () => {
  const TOOLS = ['adjust', 'crop'] as const;

  test.each(TOOLS)('needs tiles on the canvas: "%s"', (tool) => {
    const { now } = editor();
    now().setMode(tool);
    expect(now().mode.kind).toBe('tiles');
    now().run(place(SQUARE));
    now().setMode(tool);
    expect(now().mode.kind).toBe(tool);
    // Undo takes the last one away.
    now().undo();
    expect(now().design.groups).toEqual([]);
    expect(now().mode).toEqual({ kind: 'tiles', selection: NOTHING });
  });

  test.each(TOOLS)('ends with its design, and when strips are shown: "%s"', (tool) => {
    const { now } = editor(GIRIH);
    now().setMode(tool);
    now().open(GIRIH, 'other');
    expect(now().mode.kind).toBe('tiles');
    now().setMode(tool);
    now().setMode('strips');
    expect(now().mode).toEqual({ kind: 'strips', picked: null });
    now().setMode('tiles');
    expect(now().mode.kind).toBe('tiles');
  });

  test.each(TOOLS)('stays while undo and redo change tiles, and leaves for strips: "%s"', (tool) => {
    const { now } = editor(GIRIH);
    now().run(place(defined(GIRIH.palette[0], 'tile'), 900));
    now().run({ kind: 'setSettings', settings: { thickness: 9 } });
    now().setMode(tool);
    now().undo();
    expect(now().mode.kind).toBe('strips');
    now().setMode(tool);
    for (const step of ['undo', 'redo'] as const) {
      now()[step]();
      expect(now().mode.kind).toBe(tool);
    }
  });

  test('for crops lets go of the place of the keyboard once there are other tiles', () => {
    const { now } = editor(GIRIH);
    const { id, tiles } = group(now().design, 0);
    const [first] = tiles;
    now().run({ kind: 'transformGroup', group: id, toCanvas: translation(40, 0) });
    now().setMode('crop');
    const at = { x: 1, y: 2 };
    now().aimCrop({ at });
    now().undo();
    expect(now().mode).toEqual({ kind: 'crop', group: id, at });
    const edge = defined(indexDesign(now().design).joins(id)[0], 'join').a;
    now().run({ kind: 'breakEdge', edge });
    expect(first).toBeDefined();
    expect(now().mode).toMatchObject({ kind: 'crop', at: null });
  });

  test('for crops is about the group that was selected, or else the largest', () => {
    const { now } = editor(GIRIH);
    const large = group(now().design, 0).id;
    now().run(place(defined(GIRIH.palette[0], 'tile'), 900));
    const small = group(now().design, -1).id;
    now().setMode('crop');
    expect(now().mode).toEqual({ kind: 'crop', group: large, at: null });
    now().setMode('tiles');
    now().select({ kind: 'group', group: small });
    now().setMode('crop');
    expect(now().mode).toEqual({ kind: 'crop', group: small, at: null });
    // The group is gone then.
    now().undo();
    expect(now().mode).toEqual({ kind: 'crop', group: large, at: null });
  });
});
