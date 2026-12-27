import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defined, degrees, edgeIndex, type TileDefId, tileDefId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { translation } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../../src/core/model/designIndex.ts';
import type { Motif, TileDef, TileShape } from '../../../src/core/model/tile.ts';
import { defaultMotif } from '../../../src/core/pattern/parameters.ts';
import { MotifDrafts } from '../../../src/editor/motif/draft.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import { hasUnsavedChanges, shownDesign } from '../../../src/editor/store/editorState.ts';
import { ONLY_STRIPS_CHANGED } from '../../../src/editor/text/messages.ts';
import { idSource } from '../../support/compare.ts';
import { strandsOn } from '../../support/drawn.ts';

const star = (angle: number): Motif => ({ kind: 'star', angle: degrees(angle), depth: 2 });
const tile = (id: string, sides: number, motif: Motif): TileDef => ({
  id: tileDefId(id),
  shape: { kind: 'regular', sides },
  motif,
});
const DECAGON = tile('decagon', 10, star(50));
const SQUARE = tile('square', 4, { kind: 'none' });
const DESIGN: Design = { ...EMPTY_DESIGN, palette: [DECAGON, SQUARE] };
/** On a pentagon, both of its strands leave the tile. */
const outside = (shape: TileShape): Motif => {
  const motif = defaultMotif('custom', shape);
  if (motif.kind !== 'custom') throw new Error('Not custom');
  return {
    ...motif,
    templates: motif.templates.map((it) => ({
      ...it,
      symmetry: 'none',
      controlPoints: [{ x: 0, y: -1 }],
    })),
  };
};

/** An editor with a panel that opens and follows its draft like the real one. */
function editor(design = DESIGN) {
  const store = createEditorStore(idSource('new'));
  store.getState().open(design, 'test');
  const drafts = new MotifDrafts(store, (run) => run());
  const now = store.getState;
  let stop = () => {};
  /** Without `click`, the panel is already there, as after a message brought it back. */
  const panel = (def: TileDefId, click = true) => {
    if (click) now().showPanel({ kind: 'motif', def });
    stop();
    const draft = defined(drafts.open(def), 'draft');
    stop = draft.follow();
    return draft;
  };
  const close = () => {
    now().showPanel(null);
    stop();
  };
  const saved = (def: TileDef = DECAGON) => now().design.palette.find(({ id }) => id === def.id)?.motif;
  const shown = (def: TileDef = DECAGON) => shownDesign(now()).palette.find(({ id }) => id === def.id)?.motif;
  return { store, now, panel, close, saved, shown };
}
/** Longer than it is high, so the motif that it starts with leaves it. */
const LONG: TileDef = {
  id: tileDefId('long'),
  shape: {
    kind: 'measured',
    vertices: [
      { x: 50, y: 25 },
      { x: -50, y: 25 },
      { x: -50, y: -25 },
      { x: 50, y: -25 },
    ],
  },
  motif: { kind: 'none' },
};
const place = (def: TileDef, x = 0): Command => ({ kind: 'placeTile', def: def.id, at: translation(x, 0) });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a draft', () => {
  test('is shown, but only Apply changes the design, in one step', () => {
    const { now, panel, saved, shown } = editor();
    const draft = panel(DECAGON.id);
    expect(now().preview).toBeNull();
    draft.change(star(60), 'angle');
    draft.change(star(61), 'angle');
    expect(shown()).toEqual(star(61));
    expect(saved()).toEqual(star(50));
    expect(hasUnsavedChanges(now())).toBe(true);
    expect(draft.apply()).toBe(true);
    expect(saved()).toEqual(star(61));
    expect(now().past).toHaveLength(1);
    now().undo();
    expect(saved()).toEqual(star(50));
  });

  test('is drawn once per frame, and what comes in between is skipped', () => {
    const store = createEditorStore(idSource('new'));
    store.getState().open(DESIGN, 'test');
    store.getState().showPanel({ kind: 'motif', def: DECAGON.id });
    const frames: (() => void)[] = [];
    const draft = defined(new MotifDrafts(store, (run) => void frames.push(run)).open(DECAGON.id), 'draft');
    const stop = draft.follow();
    let drawn = 0;
    store.subscribe(() => drawn++);
    for (let angle = 51; angle <= 60; angle++) draft.change(star(angle), 'angle');
    expect([frames.length, drawn]).toEqual([1, 0]);
    frames.pop()?.();
    expect(drawn).toBe(1);
    expect(shownDesign(store.getState()).palette[0]?.motif).toEqual(star(60));
    draft.change(star(70), 'angle');
    store.getState().showPanel(null);
    stop();
    frames.pop()?.();
    expect(store.getState().draft).toBeNull();
  });

  test('goes away with Cancel, without a word', () => {
    const { now, panel, close, saved, shown } = editor();
    const draft = panel(DECAGON.id);
    draft.change(star(60), 'angle');
    draft.cancel();
    close();
    expect([saved(), shown()]).toEqual([star(50), star(50)]);
    expect(now()).toMatchObject({ draft: null, notice: null, past: [] });
  });

  test('stays in view when the design changes', () => {
    const { now, panel, shown } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    now().run(place(DECAGON));
    expect(shown()).toEqual(star(60));
    expect(shownDesign(now()).groups).toHaveLength(1);
    now().run({ kind: 'deleteTileDef', def: DECAGON.id });
    expect(now().notice?.tone).toBe('error');
    expect(shown()).toEqual(star(60));
  });

  test('can’t be applied while a strand leaves the tile', () => {
    const { now, panel, saved } = editor();
    const draft = panel(DECAGON.id);
    draft.change(outside(DECAGON.shape), null);
    expect(draft.apply()).toBe(false);
    expect(now().notice).toMatchObject({ tone: 'error', text: expect.stringContaining('leave the decagon') });
    expect(saved()).toEqual(star(50));
    expect(draft.state.getState().motif.kind).toBe('custom');
    draft.change(star(60), null);
    expect(draft.apply()).toBe(true);
    expect(now().notice).toBeNull();
  });

  test('of a tile without a motif starts with one that suits it, and that alone is no work to lose', () => {
    const { now, panel, close, shown } = editor();
    panel(SQUARE.id);
    expect(shown(SQUARE)).toEqual(defaultMotif('star', SQUARE.shape));
    expect(hasUnsavedChanges(now())).toBe(false);
    close();
    expect(now().notice).toBeNull();
    expect(shown(SQUARE)).toEqual({ kind: 'none' });
    const other = editor({ ...EMPTY_DESIGN, palette: [LONG] });
    other.panel(LONG.id);
    expect(other.shown(LONG)?.kind).toBe('hankin');
  });

  test('is applied by saving, also if it is only what the tile started with', () => {
    const { now, panel, saved } = editor();
    panel(SQUARE.id);
    expect(now().draft?.apply()).toBe(true);
    expect(saved(SQUARE)).toEqual(defaultMotif('star', SQUARE.shape));
    expect(now().past).toHaveLength(1);
    expect(now().draft?.apply()).toBe(true);
    expect(now().past).toHaveLength(1);

    const other = editor({ ...EMPTY_DESIGN, palette: [LONG] });
    other.panel(LONG.id);
    expect(other.now().draft?.apply()).toBe(false);
    expect(other.saved(LONG)).toEqual({ kind: 'none' });
  });
});

describe('choosing a motif', () => {
  test('what is offered for a kind is worked out once', () => {
    const { panel, close } = editor();
    const offered = panel(DECAGON.id).motifOf('custom');
    close();
    expect(panel(DECAGON.id).motifOf('custom')).toBe(offered);
  });

  test('pointing at one shows it and leaves no trace', () => {
    const { panel, shown } = editor();
    const draft = panel(DECAGON.id);
    draft.tryOut('rosette');
    expect(shown()).toEqual(defaultMotif('rosette', DECAGON.shape));
    expect(draft.state.getState().motif).toEqual(star(50));
    draft.tryOut(null);
    expect(shown()).toEqual(star(50));
  });

  test('the last values of each motif come back, also when the panel is opened again', () => {
    const { panel, close } = editor();
    const draft = panel(DECAGON.id);
    draft.change(star(70), 'angle');
    draft.choose('hankin');
    draft.choose('star');
    expect(draft.state.getState().motif).toEqual(star(70));
    draft.choose('rosette');
    draft.cancel();
    close();
    const again = panel(DECAGON.id);
    expect(again.state.getState().motif).toEqual(star(50));
    again.choose('rosette');
    again.choose('star');
    expect(again.state.getState().motif).toEqual(star(50));
  });

  test('Custom starts with one pattern, which is selected', () => {
    const { panel } = editor();
    const draft = panel(DECAGON.id);
    draft.choose('custom');
    expect(draft.state.getState()).toMatchObject({
      motif: defaultMotif('custom', DECAGON.shape),
      selected: [0],
    });
  });
});

describe('leaving a draft', () => {
  test('closing the panel offers to bring it back, with its steps', () => {
    const { now, panel, close, shown } = editor();
    const draft = panel(DECAGON.id);
    draft.change(star(60), 'angle');
    draft.choose('rosette');
    close();
    expect(shown()).toEqual(star(50));
    expect(now().notice).toMatchObject({ text: 'The new motif of the decagon wasn’t applied.' });
    now().notice?.action?.run();
    expect(now().panel?.def).toBe(DECAGON.id);
    panel(DECAGON.id, false);
    expect(shown()?.kind).toBe('rosette');
    now().undo();
    expect(shown()).toEqual(star(60));
    now().undo();
    expect(shown()).toEqual(star(50));
  });

  test('what was left once isn’t there the next time', () => {
    const { panel, close, shown, now } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    close();
    now().notice?.action?.run();
    panel(DECAGON.id, false);
    close();
    panel(DECAGON.id);
    expect(shown()).toEqual(star(50));
  });

  test('opening another tile applies it', () => {
    const { now, panel, saved, shown } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    panel(SQUARE.id);
    expect(saved()).toEqual(star(60));
    expect(now().past).toHaveLength(1);
    expect(now().notice).toMatchObject({ tone: 'info', text: 'The new motif of the decagon was applied.' });
    expect(shown(SQUARE)?.kind).toBe('star');
  });

  test('opening another tile also keeps the motif that a tile started with, or says that it is gone', () => {
    const { now, panel, saved } = editor({ ...DESIGN, palette: [...DESIGN.palette, LONG] });
    panel(SQUARE.id);
    panel(LONG.id);
    expect(saved(SQUARE)).toEqual(defaultMotif('star', SQUARE.shape));
    expect(now().notice?.text).toBe('The new motif of the square was applied.');
    panel(DECAGON.id);
    expect(saved(LONG)).toEqual({ kind: 'none' });
    expect(now().notice?.text).toMatch(/can’t be applied, because some of its strands leave/);
  });

  test('opening another tile offers it back if it can’t be applied', () => {
    const { now, panel, saved } = editor();
    panel(DECAGON.id).change(outside(DECAGON.shape), null);
    panel(SQUARE.id);
    expect(saved()).toEqual(star(50));
    expect(now().notice?.text).toMatch(/can’t be applied, because some of its strands leave/);
    now().notice?.action?.run();
    expect(panel(DECAGON.id, false).state.getState().motif.kind).toBe('custom');
  });

  test('without changes, nothing is said', () => {
    const { now, panel, close } = editor();
    const draft = panel(DECAGON.id);
    draft.change(star(60), 'angle');
    draft.change(star(50), 'angle');
    panel(SQUARE.id);
    close();
    expect(now()).toMatchObject({ notice: null, past: [], draft: null });
  });

  test('deleting the tile offers to bring both back', () => {
    const { now, panel, saved } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    now().run({ kind: 'deleteTileDef', def: DECAGON.id });
    expect(now().panel).toBeNull();
    expect(now().notice?.text).toBe('The decagon was deleted before its new motif was applied.');
    now().notice?.action?.run();
    expect(saved()).toEqual(star(60));
  });

  test('of two tiles that are called the same, the message says which one', () => {
    const other = { ...DECAGON, id: tileDefId('other') };
    const { now, panel, close } = editor({ ...DESIGN, palette: [DECAGON, other] });
    panel(other.id).change(star(60), 'angle');
    close();
    expect(now().notice?.text).toBe('The new motif of the decagon 2 wasn’t applied.');
    panel(other.id).change(star(60), 'angle');
    now().run({ kind: 'deleteTileDef', def: other.id });
    expect(now().notice?.text).toBe('The decagon 2 was deleted before its new motif was applied.');
  });

  test('bringing back a tile that is there again only changes its motif', () => {
    const { now, panel, saved } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    now().run({ kind: 'deleteTileDef', def: DECAGON.id });
    const { action } = defined(now().notice, 'notice');
    now().undo();
    expect(saved()).toEqual(star(50));
    action?.run();
    expect(saved()).toEqual(star(60));
    expect(now().design.palette).toHaveLength(2);
  });

  test('what was done in the meantime is one step back when a draft is brought back', () => {
    const { now, panel, close, shown } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    close();
    const { action } = defined(now().notice, 'notice');
    panel(DECAGON.id).change(star(80), 'angle');
    action?.run();
    expect(shown()).toEqual(star(60));
    now().undo();
    expect(shown()).toEqual(star(80));
  });

  test('opening another design drops it, whoever hears of that first', () => {
    const { store, now, panel } = editor();
    const stop = store.subscribe(({ opened }, before) => {
      if (opened !== before.opened) now().setSwitch('linking', true);
    });
    const draft = panel(DECAGON.id);
    draft.change(star(60), null);
    now().open(EMPTY_DESIGN, 'other');
    expect(now().notice).toBeNull();
    expect(now().draft).toBeNull();
    stop();
  });

  test('opening another design drops it', () => {
    const { now, panel } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    now().open(DESIGN, 'other');
    expect(now()).toMatchObject({ draft: null, preview: null, panel: null, notice: null });
    expect(hasUnsavedChanges(now())).toBe(false);
  });

  test('what a message brings back can be gone by then', () => {
    const { now, panel, close } = editor();
    panel(DECAGON.id).change(star(60), 'angle');
    close();
    const { action } = defined(now().notice, 'notice');
    now().run({ kind: 'deleteTileDef', def: DECAGON.id });
    action?.run();
    expect(now().panel).toBeNull();
    expect(now().notice).toMatchObject({ tone: 'error' });
  });
});

describe('undo and redo', () => {
  test('changes of the same setting right after each other are one step', () => {
    const { now, panel, shown } = editor();
    const draft = panel(DECAGON.id);
    for (const angle of [51, 52, 53]) draft.change(star(angle), 'angle');
    vi.advanceTimersByTime(1500);
    draft.change(star(60), 'angle');
    draft.change({ kind: 'star', angle: degrees(60), depth: 3 }, 'depth');
    const seen = [];
    while (now().draft?.undo) {
      now().undo();
      seen.push(shown());
    }
    expect(seen).toEqual([star(60), star(53), star(50)]);
    for (let i = 0; i < 3; i++) now().redo();
    expect(shown()).toEqual({ kind: 'star', angle: 60, depth: 3 });
    expect(now().draft?.redo).toBeNull();
  });

  test('one drag is one step, however long the pointer rests, and the next one is another', () => {
    const { now, panel, shown } = editor();
    const draft = panel(DECAGON.id);
    const drag = (...angles: readonly number[]) => {
      draft.press();
      for (const angle of angles) {
        vi.advanceTimersByTime(5000);
        draft.change(star(angle), 'angle');
      }
      draft.release();
      vi.advanceTimersByTime(100);
    };
    drag(51, 52, 53);
    drag(54, 55);
    draft.change(star(56), 'angle');
    now().undo();
    expect(shown()).toEqual(star(53));
    now().undo();
    expect(shown()).toEqual(star(50));
    expect(now().draft?.undo).toBeNull();
  });

  test('a drag that is cancelled leaves no trace', () => {
    const { now, panel, close, shown } = editor();
    const draft = panel(DECAGON.id);
    draft.change(star(60), 'angle');
    now().undo();
    const putBack = draft.remember();
    draft.change(star(70), 'angle');
    draft.change(star(50.000001), 'angle');
    putBack();
    expect(shown()).toEqual(star(50));
    expect(hasUnsavedChanges(now())).toBe(false);
    expect(now().draft?.undo).toBeNull();
    now().redo();
    expect(shown()).toEqual(star(60));
    now().undo();
    close();
    expect(now().notice).toBeNull();
  });

  test('take turns with the steps of the design, in the order in which things were done', () => {
    const { now, panel, shown } = editor();
    now().run(place(DECAGON));
    const draft = panel(DECAGON.id);
    const state = () => [now().design.groups.length, shown()];
    const seen = [state()];
    const steps = [
      () => draft.change(star(60), 'angle'),
      () => now().run(place(DECAGON, 300)),
      () => draft.change(star(70), 'angle'),
      () => draft.choose('hankin'),
      () => now().run(place(SQUARE, 600)),
    ];
    for (const step of steps) {
      step();
      seen.push(state());
    }
    for (const expected of seen.slice(0, -1).toReversed()) {
      now().undo();
      expect(state()).toEqual(expected);
    }
    for (const expected of seen.slice(1)) {
      now().redo();
      expect(state()).toEqual(expected);
    }
    // And on through what was there before the panel.
    for (let i = 0; i < 6; i++) now().undo();
    expect(now().design.groups).toHaveLength(0);
    now().undo();
    expect(shown()).toEqual(star(50));
  });

  describe('of a tile that was added while the design was open', () => {
    const PENTAGON = tile('pentagon', 5, { kind: 'none' });
    /** Everything is undone: two changes to its motif, and then the tile itself. */
    const undone = () => {
      const made = editor();
      made.now().run({ kind: 'addTileDef', def: PENTAGON });
      const draft = made.panel(PENTAGON.id);
      draft.choose('rosette');
      draft.change({ kind: 'rosette', angle: degrees(30.05), depth: 3 }, 'angle');
      while (made.now().past.length > 0) made.now().undo();
      expect(made.shown(PENTAGON)).toBeUndefined();
      expect(made.now()).toMatchObject({ panel: null, notice: null });
      return made;
    };

    test('redo brings back the tile, its panel and all that was done there', () => {
      const { now, panel, shown } = undone();
      now().redo();
      expect(now().panel?.def).toBe(PENTAGON.id);
      panel(PENTAGON.id, false);
      now().redo();
      expect(shown(PENTAGON)).toEqual(defaultMotif('rosette', PENTAGON.shape));
      now().redo();
      expect(shown(PENTAGON)).toEqual({ kind: 'rosette', angle: 30.05, depth: 3 });
      expect(now().draft?.redo).toBeNull();
      now().undo();
      now().undo();
      now().undo();
      expect(shown(PENTAGON)).toBeUndefined();
    });

    test('its steps wait while another tile is open, and the design may change in between', () => {
      const { now, panel, close, shown } = undone();
      panel(DECAGON.id);
      now().redo();
      expect(now().panel?.def).toBe(DECAGON.id);
      close();
      now().run(place(DECAGON));
      panel(PENTAGON.id);
      expect(shown(PENTAGON)).toEqual(defaultMotif('star', PENTAGON.shape));
      now().redo();
      now().redo();
      expect(shown(PENTAGON)).toEqual({ kind: 'rosette', angle: 30.05, depth: 3 });
      expect(now().design.groups).toHaveLength(1);
    });

    test('nothing opens by itself once redo can’t bring the tile back any more', () => {
      const { now } = undone();
      now().run(place(DECAGON));
      now().run({ kind: 'addTileDef', def: PENTAGON });
      expect(now().panel).toBeNull();
    });

    test('nothing opens by itself after deleting the tile and undoing that', () => {
      const { now, panel } = editor();
      panel(DECAGON.id).change(star(60), 'angle');
      now().undo();
      now().run({ kind: 'deleteTileDef', def: DECAGON.id });
      now().undo();
      expect(now().panel).toBeNull();
    });
  });

  describe('of what only strips show', () => {
    const changed = () => {
      const made = editor();
      made.now().run({ kind: 'setSettings', settings: { thickness: 9 } });
      return made;
    };

    test('goes to them and closes the panel, once nothing in that is left to lose', () => {
      const { now, panel, shown } = changed();
      panel(SQUARE.id).change(star(60), 'angle');
      now().undo();
      expect(now().panel).not.toBeNull();
      now().undo();
      expect(now()).toMatchObject({ mode: { kind: 'strips' }, panel: null, draft: null, notice: null });
      expect(shown(SQUARE)).toEqual({ kind: 'none' });
    });

    test('keeps a panel with changes, and says what happens', () => {
      const { now, panel, shown } = changed();
      now().undo();
      now().setMode('tiles');
      panel(DECAGON.id).change(star(60), 'angle');
      now().redo();
      expect(now().design.settings.thickness).toBe(9);
      expect(now()).toMatchObject({ mode: { kind: 'tiles' }, panel: { def: DECAGON.id } });
      expect(now().notice?.text).toBe(ONLY_STRIPS_CHANGED);
      expect(shown()).toEqual(star(60));
    });
  });

  test('undoing an earlier change of the same tile shows it in the open panel', () => {
    const { now, panel, shown } = editor();
    now().run({ kind: 'setMotifs', motifs: [{ def: DECAGON.id, motif: star(80) }] });
    const draft = panel(DECAGON.id);
    now().undo();
    expect(draft.state.getState().motif).toEqual(star(50));
    now().redo();
    expect(draft.state.getState().motif).toEqual(star(80));
    draft.change(star(81), 'angle');
    now().undo();
    now().undo();
    expect(shown()).toEqual(star(50));
  });
});

describe('an inferred motif', () => {
  const infer: Motif = { kind: 'infer' };
  const isEmpty = (design: Design, def: TileDef) =>
    allTiles(indexDesign(design))
      .filter((placed) => placed.def.id === def.id)
      .every(({ id }) => strandsOn(design, id).strands.length === 0);
  /** Four squares around another one, which continues them. */
  const cross = () => {
    const [outer, middle] = [tile('outer', 4, star(60)), tile('middle', 4, { kind: 'none' })];
    const made = editor({ ...EMPTY_DESIGN, palette: [outer, middle] });
    made.now().run(place(middle));
    const { id } = defined(made.now().design.groups[0]?.tiles[0], 'tile');
    for (const edge of [0, 1, 2, 3]) {
      const moving = { def: outer.id, edge: edgeIndex(0, 4) };
      made.now().run({ kind: 'joinEdges', fixed: { tile: id, edge: edgeIndex(edge, 4) }, moving });
    }
    return { ...made, outer, middle };
  };

  test('is seen on the canvas at once, and is a single step', () => {
    const { now, panel, middle } = cross();
    const steps = now().past.length;
    const draft = panel(middle.id);
    draft.choose('infer');
    expect(isEmpty(shownDesign(now()), middle)).toBe(false);
    expect(isEmpty(now().design, middle)).toBe(true);
    draft.apply();
    expect(isEmpty(now().design, middle)).toBe(false);
    expect(now().past).toHaveLength(steps + 1);
    now().undo();
    expect(isEmpty(now().design, middle)).toBe(true);
  });

  test('keeps its strands when its panel is opened and closed, or left for strips', () => {
    const { now, panel, middle } = cross();
    now().run({ kind: 'setMotifs', motifs: [{ def: middle.id, motif: infer }] });
    const { design } = now();
    panel(middle.id);
    now().showPanel(null);
    expect(now().design).toBe(design);
    panel(middle.id);
    now().setMode('strips');
    expect(now()).toMatchObject({ design, notice: null });
    expect(isEmpty(now().design, middle)).toBe(false);
  });

  test('follows while the tile next to it is changed', () => {
    const { now, panel, outer, middle } = cross();
    now().run({ kind: 'setMotifs', motifs: [{ def: middle.id, motif: infer }] });
    const { id } = defined(now().design.groups[0]?.tiles[0], 'tile');
    const before = strandsOn(shownDesign(now()), id);
    panel(outer.id).change(star(50), 'angle');
    const after = strandsOn(shownDesign(now()), id);
    expect(after.strands).toHaveLength(before.strands.length);
    expect(after.strands).not.toEqual(before.strands);
    // The canvas only has to draw the path that they share again.
    expect(after.id).toBe(before.id);
    expect(shownDesign(now()).groups).toBe(now().design.groups);
  });

  test('needs no copy on the canvas', () => {
    const { now, panel, saved } = editor();
    const draft = panel(DECAGON.id);
    draft.choose('infer');
    expect(draft.apply()).toBe(true);
    expect(saved()).toEqual(infer);
    expect(now().notice).toBeNull();
  });
});

test('a tile that is gone has no draft', () => {
  const { store } = editor();
  expect(new MotifDrafts(store, (run) => run()).open(tileDefId('gone'))).toBeNull();
});
