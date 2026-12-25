import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, groupId, tileDefId, tileId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { openDesign } from '../../../src/core/file/openDesign.ts';
import { compose, identity, translation } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { DesignIndex, indexDesign } from '../../../src/core/model/designIndex.ts';
import type { Motif, TileDef } from '../../../src/core/model/tile.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import {
  type Draft,
  type EditorState,
  hasUnsavedChanges,
  isAtStart,
  selectionOf,
  shownDesign,
} from '../../../src/editor/store/editorState.ts';
import { keepSelection, NOTHING, type Selection } from '../../../src/editor/store/mode.ts';
import { idSource } from '../../support/compare.ts';
import { galleryText } from '../../support/largeDesign.ts';
import { choice, commandFrom, EXACT_TILES } from '../../support/randomCommands.ts';

const SQUARE = defined(EXACT_TILES[1], 'square');
const TRIANGLE = defined(EXACT_TILES[0], 'triangle');
const WITH_TILES: Design = { ...EMPTY_DESIGN, palette: [SQUARE, TRIANGLE] };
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
    apply: () => {},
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

  test('is below what someone tries out, and stays when that ends', () => {
    const { now } = editor();
    now().setDraft(draftOf(star));
    now().tryOut(place(SQUARE));
    expect(shownDesign(now()).groups).toHaveLength(1);
    expect(shown(now())).toEqual(star);
    now().tryOut(null);
    expect(shownDesign(now()).groups).toHaveLength(0);
    expect(shown(now())).toEqual(star);
  });

  test('that does nothing isn’t shown', () => {
    const { now } = editor();
    now().setDraft(draftOf(SQUARE.motif));
    expect(now().preview).toBeNull();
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
    now().setDraft({ commands, unsaved: commands, undo: null, redo: null, apply: () => {} });
    const { id } = group(now().design, 0);
    now().raise(id);
    expect(shownDesign(now()).groups.at(-1)?.id).toBe(id);
    expect(shownDesign(now()).palette[0]?.motif).toEqual(motif);
  });
});

describe('the view', () => {
  const view = compose(translation<'canvas', 'screen'>(30, 40), identity<'canvas', 'canvas'>());

  test('is no undo step and leaves redo alone', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().undo();
    now().setView(view);
    expect(now().design.view).toEqual(view);
    expect(now().past).toEqual([]);
    expect(now().future).toHaveLength(1);
  });

  test('stays when a change is undone and done again', () => {
    const { now } = editor();
    now().run(place(SQUARE));
    now().setView(view);
    now().undo();
    expect(now().design.view).toEqual(view);
    now().redo();
    expect(now().design.view).toEqual(view);
  });

  test('moving it neither ends a preview nor counts as a change', () => {
    const { now } = editor();
    now().tryOut(place(SQUARE));
    now().setView(view);
    expect(now().preview).not.toBeNull();
    expect(hasUnsavedChanges(now())).toBe(false);
  });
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
    now().run({ kind: 'joinEdges', fixed, moving, planar: true });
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
    now().run({ kind: 'joinEdges', fixed, moving, planar: true });
    const { id } = group(now().design, 0);
    // One of the two halves gets a new name, and it isn't said which one.
    for (const { tile } of [fixed, moving]) {
      now().select({ kind: 'group', group: id, tile });
      now().run({ kind: 'breakEdge', edge: fixed });
      const stayed = group(now().design, 0).tiles.some((other) => other.id === tile);
      expect(selectionOf(now())).toEqual(stayed ? { kind: 'group', group: id, tile } : NOTHING);
      now().undo();
    }
    now().select({ kind: 'join', edge: moving });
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

describe('a preview', () => {
  test('is shown instead of the design and changes nothing', () => {
    const { now } = editor();
    now().tryOut(place(SQUARE));
    expect(shownDesign(now()).groups).toHaveLength(1);
    expect(now().design).toBe(WITH_TILES);
    expect(now().past).toEqual([]);
    now().tryOut(null);
    expect(shownDesign(now())).toBe(WITH_TILES);
  });

  test('starts from the design each time, not from the last preview', () => {
    const { now } = editor();
    now().tryOut(place(SQUARE));
    now().tryOut(place(TRIANGLE));
    expect(shownDesign(now()).groups).toHaveLength(1);
  });

  test('a refused one shows the design, without a message', () => {
    const { now } = editor();
    now().tryOut(place(SQUARE));
    expect(now().tryOut({ kind: 'deleteGroup', group: groupId('gone') }).ok).toBe(false);
    expect(now().preview).toBeNull();
    expect(now().notice).toBeNull();
  });

  test('ends with every change', () => {
    const { now } = editor();
    const changes = [
      () => now().run(place(SQUARE)),
      () => now().undo(),
      () => now().redo(),
      () => now().run({ kind: 'deleteGroup', group: groupId('gone') }),
      () => now().open(EMPTY_DESIGN, 'empty'),
    ];
    for (const change of changes) {
      now().tryOut({ kind: 'clearCanvas' });
      expect(now().preview).not.toBeNull();
      change();
      expect(now().preview).toBeNull();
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

  test('every part of a design except the view counts as a change', () => {
    for (const part of Object.keys(EMPTY_DESIGN)) {
      const changed = { ...EMPTY_DESIGN, [part]: {} };
      expect(hasUnsavedChanges({ design: changed, saved: EMPTY_DESIGN }), part).toBe(part !== 'view');
    }
  });

  test('a design that uses a switch turns it on', () => {
    const { now } = editor();
    expect(now().switches).toEqual({ planar: true, inferredMotifs: false });
    const rampart = openDesign(galleryText('rampart'), idSource());
    now().open(defined(rampart.ok ? rampart.value : null, 'Rampart'), 'rampart');
    expect(now().switches).toEqual({ planar: false, inferredMotifs: false });
    now().open({ ...EMPTY_DESIGN, palette: [{ ...SQUARE, motif: { kind: 'infer' } }] }, 'inferred');
    expect(now().switches).toEqual({ planar: true, inferredMotifs: true });
  });
});

describe('a step with a name', () => {
  const { now } = editor();
  const move = (x: number, step?: string) =>
    now().run(
      { kind: 'transformGroup', group: group(now().design, 0).id, toCanvas: translation(x, 0) },
      undefined,
      step,
    );

  test('goes on for as long as nothing else happens', () => {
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
    const draft = { commands: [], unsaved: [], undo: null, redo: null, apply: () => {} };
    move(12, 'move');
    now().setDraft(draft);
    move(13, 'move');
    expect(now().past).toHaveLength(steps);
    now().setDraft({ ...draft, undo: () => {} });
    move(14, 'move');
    expect(now().past).toHaveLength(steps + 1);
    now().setDraft(null);
  });
});

describe('a switch', () => {
  test('can be turned off if the design doesn’t need it', () => {
    const { now } = editor();
    now().setSwitch('planar', false);
    now().setSwitch('inferredMotifs', true);
    expect(now().switches).toEqual({ planar: false, inferredMotifs: true });
    now().run(place(SQUARE));
    now().setSwitch('planar', true);
    now().setSwitch('inferredMotifs', false);
    expect(now().switches).toEqual({ planar: true, inferredMotifs: false });
    expect(now().notice).toBeNull();
  });

  test('stays on for as long as the design needs it, and undo can bring that back', () => {
    const { now } = editor();
    now().setSwitch('planar', false);
    now().run(place(SQUARE));
    const { design } = now();
    now().run({ kind: 'joinEdges', fixed: edge(design, 0, 0), moving: edge(design, 0, 2), planar: false });
    now().setSwitch('planar', true);
    expect(now().switches.planar).toBe(false);
    expect(now().notice).toMatchObject({ tone: 'error', text: expect.stringContaining('Break those joins') });
    now().run({ kind: 'breakEdge', edge: edge(now().design, 0, 0) });
    now().setSwitch('planar', true);
    expect(now().switches.planar).toBe(true);
    now().undo();
    expect(now().switches.planar).toBe(false);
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
      const withoutView = (design: Design) => ({ ...design, view: null });
      for (const design of designs.slice(0, -1).reverse()) {
        now().undo();
        expect(withoutView(now().design)).toEqual(withoutView(design));
        check();
      }
      for (const design of designs.slice(1)) {
        now().redo();
        expect(withoutView(now().design)).toEqual(withoutView(design));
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
