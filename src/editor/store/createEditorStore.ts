import { createStore, type StoreApi } from 'zustand/vanilla';
import { assertNever, defined, type HexColor, hexColor } from '../../core/brand.ts';
import type { Command, Outcome } from '../../core/commands/command.ts';
import { executeAll } from '../../core/commands/execute.ts';
import { identity } from '../../core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../core/model/design.ts';
import { sameData } from '../../core/model/sameData.ts';
import { withHiddenApart } from '../../core/trace/settleColors.ts';
import { commandMessage, cropMessage, ONLY_STRIPS_CHANGED } from '../text/messages.ts';
import { NO_RELATIONS, withOwnChoices } from './adjusting.ts';
import {
  type Draft,
  type EditorState,
  linePickOf,
  type Notice,
  type Panel,
  type Switches,
  selectionOf,
} from './editorState.ts';
import { afterChange, NOTHING, type Selection, SHOWN_IN, startOf, withSelection } from './mode.ts';
import { sameStrips } from './sameStrips.ts';
import { sameTiles } from './sameTiles.ts';

/** Steps share what didn't change, but each join in a large design makes new lists of all its tiles. */
const MAX_UNDO_STEPS = 200;
/** ms between two changes with the same name that still count as one step. See StepName. */
const SAME_STEP = 1000;

/** Red, as in the legacy app. */
const FIRST_BRUSH = defined(hexColor('#F44336'), 'color');

/** The first color that can be seen in a design, so that nothing is listed that isn't there. */
function firstBrushFor(design: Design): HexColor {
  const { design: apart, hidden } = withHiddenApart(design);
  return apart.colors.find(({ id }) => !hidden.has(id))?.color ?? FIRST_BRUSH;
}

const plainDesigns = new WeakMap<Design, Design>();
/** The same one each time, because the first command for a design has to look at all of its tiles. */
function withoutColors(design: Design): Design {
  const plain = plainDesigns.get(design) ?? { ...design, colors: [] };
  plainDesigns.set(design, plain);
  return plain;
}

export const UNTITLED = 'untitled';

export type EditorStore = StoreApi<EditorState>;

/** What a step did to the brush. */
interface BrushChange {
  readonly before: HexColor | null;
  readonly after: HexColor | null;
}

/** `newId` must return a different string each time. */
export function createEditorStore(newId: () => string): EditorStore {
  return createStore<EditorState>()((set, get) => {
    const change = (design: Design, commands: Command | readonly Command[]): Outcome =>
      executeAll(design, 'kind' in commands ? [commands] : commands, newId);

    /** null if there is nothing to see besides the design. Without colors, because only tiles show it, at each step of a slider. */
    const withDraft = (design: Design, draft: Draft | null = get().draft): Design | null => {
      const plain = withoutColors(design);
      const result = change(plain, draft?.commands ?? []);
      return result.ok && result.value !== plain ? result.value : null;
    };

    /** By the design that a step has led to. Most steps have nothing to do with the brush. */
    const brushChanges = new WeakMap<Design, BrushChange>();
    /** The brush once the step to `made` is undone, or done again. It stays if someone has taken another one since. */
    const brushWith = (made: Design, isUndo: boolean): HexColor | null => {
      const { brush } = get();
      const { before, after } = brushChanges.get(made) ?? { before: brush, after: brush };
      const [from, to] = isUndo ? [after, before] : [before, after];
      return brush === from ? to : brush;
    };

    /** What has to follow whenever another design takes the place of this one. */
    const withDesign = (design: Design, selection: Selection = selectionOf(get())) => ({
      design,
      preview: withDraft(design),
      mode: withSelection(afterChange(get().mode, get().design, design), selection, design),
      panel: keepPanel(get().panel, design),
      lastStep: null,
      notice: get().notice?.isAboutChange ? null : withoutRefusal(get().notice),
    });

    /** Goes to an earlier or a later design, and to where the difference can be seen. */
    const goTo = (design: Design) => {
      const { design: before, draft } = get();
      const next = withDesign(design);
      const here = SHOWN_IN[next.mode.kind];
      if (next.mode.kind === 'paper' && isOnlyFlat(before, design))
        return { ...next, mode: startOf('strips', design) };
      const there = here === 'tiles' ? 'strips' : 'tiles';
      if (!looksSame[here](before, design) || looksSame[there](before, design)) return next;
      if (!draft?.unsaved) return { ...next, mode: startOf(there, design), panel: null };
      // Whoever changes a motif would lose the panel.
      return { ...next, notice: nextNotice(next.notice, { tone: 'info', text: ONLY_STRIPS_CHANGED }) };
    };

    return {
      design: EMPTY_DESIGN,
      past: [],
      future: [],
      lastStep: null,
      saved: EMPTY_DESIGN,
      fileName: UNTITLED,
      keptAs: null,
      cannotKeep: false,
      template: null,
      opened: 0,
      view: identity(),
      mode: startOf('tiles', EMPTY_DESIGN),
      adjusting: NO_RELATIONS,
      brush: FIRST_BRUSH,
      paperPick: null,
      draft: null,
      preview: null,
      dialog: null,
      panel: null,
      switches: DEFAULT_SWITCHES,
      notice: null,
      opening: null,

      run: (commands, select, name, brush) => {
        const { design, past, lastStep, brush: before } = get();
        const result = change(design, commands);
        if (!result.ok) {
          get().refuse(commandMessage(result.error));
          return result;
        }
        const changed = result.value;
        const next = withDesign(changed, select?.(changed));
        if (changed === design) {
          set({ ...next, lastStep });
          return result;
        }
        const at = Date.now();
        const isSameStep =
          lastStep !== null &&
          lastStep.name === name &&
          (typeof name === 'symbol' || at - lastStep.at < SAME_STEP);
        if (brush) {
          const first = isSameStep ? brushChanges.get(design) : undefined;
          brushChanges.set(changed, { before: first ? first.before : before, after: brush });
        }
        set({
          ...next,
          brush: brush ?? before,
          past: isSameStep ? past : [...past, design].slice(-MAX_UNDO_STEPS),
          future: [],
          lastStep: name === undefined ? null : { name, at },
        });
        if (result.cropChange) {
          const text = cropMessage(result.cropChange);
          set(({ notice }) => ({ notice: nextNotice(notice, { tone: 'info', text, isAboutChange: true }) }));
        }
        return result;
      },

      setDraft: (draft) =>
        set(({ design, lastStep }) => ({
          draft,
          preview: withDraft(design, draft),
          // Its undo comes first if it was changed last, so the step of the design before that is over.
          lastStep: draft?.undo ? null : lastStep,
        })),

      raise: (group) =>
        set(({ design }) => {
          const raised = change(design, { kind: 'bringToFront', group });
          if (!raised.ok || raised.value === design) return {};
          // The last step is still the same.
          const brushChange = brushChanges.get(design);
          if (brushChange) brushChanges.set(raised.value, brushChange);
          return { design: raised.value, preview: withDraft(raised.value) };
        }),

      setView: (view) => set({ view }),

      undo: () => {
        const { past, design, future, draft } = get();
        if (draft?.undo) return draft.undo();
        const previous = past.at(-1);
        if (!previous) return;
        const brush = brushWith(design, true);
        set({ past: past.slice(0, -1), future: [design, ...future], ...goTo(previous), brush });
      },
      redo: () => {
        const { past, design, future, draft } = get();
        if (draft?.redo) return draft.redo();
        const [next, ...later] = future;
        if (!next) return;
        const brush = brushWith(next, false);
        set({ past: [...past, design], future: later, ...goTo(next), brush });
      },

      open: (design, fileName, { keptAs = null, isSaved = true, template = null, mode = 'tiles' } = {}) =>
        set(({ opened }) => ({
          ...withDesign(design, NOTHING),
          mode: startOf(mode, design),
          adjusting: NO_RELATIONS,
          brush: firstBrushFor(design),
          paperPick: null,
          draft: null,
          preview: null,
          past: [],
          future: [],
          saved: isSaved ? design : EMPTY_DESIGN,
          fileName,
          keptAs,
          cannotKeep: false,
          template,
          opened: opened + 1,
          dialog: null,
          panel: null,
          opening: null,
          // It was about the design before.
          notice: null,
          switches: DEFAULT_SWITCHES,
        })),
      rename: (fileName) => set({ fileName }),
      markSaved: (saved) => set(({ design }) => ({ saved: saved ?? design, lastStep: null })),
      setKeptAs: (keptAs, cannotKeep = false) => set({ keptAs, cannotKeep }),

      setMode: (kind) => {
        if (get().mode.kind === kind || get().draft?.apply() === false) return;
        set(({ design, notice, ...state }) => ({
          mode: startOf(kind, design, selectionOf(state)),
          panel: null,
          notice: withoutRefusal(notice),
        }));
      },
      pickStrip: (picked) => set(({ mode }) => (mode.kind === 'strips' ? { mode: { ...mode, picked } } : {})),
      pickLines: (pick) =>
        set(({ mode, notice, design, adjusting }) => {
          if (mode.kind !== 'adjust') return {};
          const next = { ...mode, ...pick };
          return {
            mode: next,
            adjusting: withOwnChoices(adjusting, design, next.picked),
            notice: withoutRefusal(notice),
          };
        }),
      setAdjusting: (change) =>
        set(({ mode, design, adjusting }) => ({
          adjusting: withOwnChoices({ ...adjusting, ...change }, design, linePickOf({ mode }).picked),
        })),
      aimCrop: (place) => set(({ mode }) => (mode.kind === 'crop' ? { mode: { ...mode, ...place } } : {})),
      setBrush: (brush) => set({ brush }),
      setPaperPick: (paperPick) => set({ paperPick }),
      select: (selection) =>
        set(({ mode, design, notice }) => ({
          mode: withSelection(mode, selection, design),
          notice: withoutRefusal(notice),
        })),
      showDialog: (dialog) => set({ dialog }),
      showPanel: (panel) =>
        set(({ design, mode, notice }) => ({
          panel: keepPanel(panel, design),
          mode: panel?.kind === 'motif' && mode.kind !== 'tiles' ? startOf('tiles', design) : mode,
          notice: withoutRefusal(notice),
        })),
      setSwitch: (name, isOn) => set(({ switches }) => ({ switches: { ...switches, [name]: isOn } })),
      say: (text, tone = 'info', action) =>
        set(({ notice }) => ({ notice: nextNotice(notice, { tone, text, action }) })),
      refuse: (text) =>
        set(({ notice }) => ({ notice: nextNotice(notice, { tone: 'error', text, isRefusal: true }) })),
      setOpening: (opening) => set({ opening }),
    };
  });
}

/** Whether two states of a design can't be told apart, by what the canvas shows. */
const looksSame = {
  tiles: sameTiles,
  strips: sameStrips,
};

/** Whether two states only differ in the strip width or the outlines, which 3D doesn't show. */
function isOnlyFlat(a: Design, b: Design): boolean {
  const { thickness, outline } = a.settings;
  const isOther = !sameData(a.settings, b.settings);
  const isRest = sameData(a.settings, { ...b.settings, thickness, outline });
  return isOther && isRest && sameStrips(a, { ...b, settings: a.settings });
}

const nextNotice = (before: Notice | null, notice: Omit<Notice, 'id'>): Notice => ({
  ...notice,
  id: (before?.id ?? 0) + 1,
});

const withoutRefusal = (notice: Notice | null): Notice | null => (notice?.isRefusal ? null : notice);

/** null if what it is about is gone. */
function keepPanel(panel: Panel | null, { palette }: Design): Panel | null {
  if (!panel) return null;
  switch (panel.kind) {
    case 'motif':
      return palette.some(({ id }) => id === panel.def) ? panel : null;
    default:
      return assertNever(panel.kind);
  }
}

const DEFAULT_SWITCHES: Switches = { linking: false, overlapping: false };
