import { createStore, type StoreApi } from 'zustand/vanilla';
import { ok, type Result } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import { execute } from '../../core/commands/execute.ts';
import { type Design, EMPTY_DESIGN } from '../../core/model/design.ts';
import { commandMessage } from '../text/messages.ts';
import { type Draft, type EditorState, type Panel, type Switches, selectionOf } from './editorState.ts';
import { NOTHING, type Selection, withSelection } from './mode.ts';

/** Steps share what didn't change, but each join in a large design makes new lists of all its tiles. */
const MAX_UNDO_STEPS = 200;

export const UNTITLED = 'untitled';

export type EditorStore = StoreApi<EditorState>;

/** `newId` must return a different string each time. */
export function createEditorStore(newId: () => string): EditorStore {
  return createStore<EditorState>()((set, get) => {
    const executeAll = (
      design: Design,
      commands: Command | readonly Command[],
    ): Result<Design, CommandError> => {
      let result: Result<Design, CommandError> = ok(design);
      for (const command of 'kind' in commands ? [commands] : commands) {
        if (!result.ok) break;
        result = execute(result.value, command, newId);
      }
      return result;
    };

    /** null if there is nothing to see besides the design. */
    const withDraft = (design: Design, draft: Draft | null = get().draft): Design | null => {
      const result = executeAll(design, draft?.commands ?? []);
      return result.ok && result.value !== design ? result.value : null;
    };

    /** What has to follow whenever another design takes the place of this one. */
    const withDesign = (design: Design, selection: Selection = selectionOf(get())) => ({
      design,
      preview: withDraft(design),
      mode: withSelection(get().mode, selection, design),
      panel: keepPanel(get().panel, design),
    });

    return {
      design: EMPTY_DESIGN,
      past: [],
      future: [],
      saved: EMPTY_DESIGN,
      fileName: UNTITLED,
      opened: 0,
      mode: { kind: 'tiles', selection: NOTHING },
      draft: null,
      preview: null,
      dialog: null,
      panel: null,
      switches: { planar: true, inferredMotifs: false },
      notice: null,
      opening: null,

      run: (commands, select) => {
        const { design, past, say } = get();
        const result = executeAll(design, commands);
        if (!result.ok) {
          set({ preview: withDraft(design) });
          say(commandMessage(result.error), 'error');
          return result;
        }
        const changed = result.value;
        const step = changed === design ? {} : { past: [...past, design].slice(-MAX_UNDO_STEPS), future: [] };
        set({ ...step, ...withDesign(changed, select?.(changed)) });
        return result;
      },

      tryOut: (commands) => {
        const { design } = get();
        const drafted = withDraft(design);
        const result = executeAll(drafted ?? design, commands ?? []);
        set({ preview: commands && result.ok ? result.value : drafted });
        return result;
      },

      setDraft: (draft) => set(({ design }) => ({ draft, preview: withDraft(design, draft) })),

      setView: (view) => {
        const result = executeAll(get().design, { kind: 'setView', view });
        if (result.ok) set({ design: result.value });
      },

      undo: () => {
        const { past, design, future, draft } = get();
        if (draft?.undo) return draft.undo();
        const previous = past.at(-1);
        if (!previous) return;
        set({
          past: past.slice(0, -1),
          future: [design, ...future],
          ...withDesign({ ...previous, view: design.view }),
        });
      },
      redo: () => {
        const { past, design, future, draft } = get();
        if (draft?.redo) return draft.redo();
        const [next, ...later] = future;
        if (!next) return;
        set({ past: [...past, design], future: later, ...withDesign({ ...next, view: design.view }) });
      },

      open: (design, fileName) =>
        set(({ opened }) => ({
          ...withDesign(design, NOTHING),
          draft: null,
          preview: null,
          past: [],
          future: [],
          saved: design,
          fileName,
          opened: opened + 1,
          dialog: null,
          panel: null,
          opening: null,
          switches: switchesFor(design),
        })),
      markSaved: (fileName) => set(({ design }) => ({ saved: design, fileName })),

      select: (selection) => set(({ mode, design }) => ({ mode: withSelection(mode, selection, design) })),
      showDialog: (dialog) => set({ dialog }),
      showPanel: (panel) => set(({ design }) => ({ panel: keepPanel(panel, design) })),
      setSwitch: (name, isOn) => set(({ switches }) => ({ switches: { ...switches, [name]: isOn } })),
      say: (text, tone = 'info', action) =>
        set(({ notice }) => ({ notice: { id: (notice?.id ?? 0) + 1, tone, text, action } })),
      setOpening: (opening) => set({ opening }),
    };
  });
}

/** null if what it is about is gone. */
const keepPanel = (panel: Panel | null, { palette }: Design): Panel | null =>
  palette.some(({ id }) => id === panel?.def) ? panel : null;

/** A design that already uses something needs its switch on. */
const switchesFor = ({ palette, groups }: Design): Switches => ({
  planar: groups.every(({ nonPlanarJoins }) => nonPlanarJoins.length === 0),
  inferredMotifs: palette.some(({ motif }) => motif.kind === 'infer'),
});
