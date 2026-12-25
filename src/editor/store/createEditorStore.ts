import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Result } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import { executeAll } from '../../core/commands/execute.ts';
import { type Design, EMPTY_DESIGN } from '../../core/model/design.ts';
import { commandMessage, switchMessage } from '../text/messages.ts';
import {
  type Draft,
  type EditorState,
  type Notice,
  type Panel,
  type Switches,
  selectionOf,
} from './editorState.ts';
import { NOTHING, type Selection, withSelection } from './mode.ts';

/** Steps share what didn't change, but each join in a large design makes new lists of all its tiles. */
const MAX_UNDO_STEPS = 200;

export const UNTITLED = 'untitled';

export type EditorStore = StoreApi<EditorState>;

/** `newId` must return a different string each time. */
export function createEditorStore(newId: () => string): EditorStore {
  return createStore<EditorState>()((set, get) => {
    const change = (design: Design, commands: Command | readonly Command[]): Result<Design, CommandError> =>
      executeAll(design, 'kind' in commands ? [commands] : commands, newId);

    /** null if there is nothing to see besides the design. */
    const withDraft = (design: Design, draft: Draft | null = get().draft): Design | null => {
      const result = change(design, draft?.commands ?? []);
      return result.ok && result.value !== design ? result.value : null;
    };

    const refuse = (text: string) =>
      set(({ notice }) => ({
        notice: { id: (notice?.id ?? 0) + 1, tone: 'error', text, isRefusal: true },
      }));

    /** What has to follow whenever another design takes the place of this one. */
    const withDesign = (design: Design, selection: Selection = selectionOf(get())) => ({
      design,
      preview: withDraft(design),
      mode: withSelection(get().mode, selection, design),
      panel: keepPanel(get().panel, design),
      switches: withNeeded(get().switches, design),
      lastStep: null,
      notice: withoutRefusal(get().notice),
    });

    return {
      design: EMPTY_DESIGN,
      past: [],
      future: [],
      lastStep: null,
      saved: EMPTY_DESIGN,
      fileName: UNTITLED,
      keptAs: null,
      opened: 0,
      mode: { kind: 'tiles', selection: NOTHING },
      draft: null,
      preview: null,
      dialog: null,
      panel: null,
      switches: DEFAULT_SWITCHES,
      notice: null,
      opening: null,

      run: (commands, select, name) => {
        const { design, past, lastStep } = get();
        const result = change(design, commands);
        if (!result.ok) {
          set({ preview: withDraft(design) });
          refuse(commandMessage(result.error));
          return result;
        }
        const changed = result.value;
        const next = withDesign(changed, select?.(changed));
        if (changed === design) {
          set({ ...next, lastStep });
          return result;
        }
        set({
          ...next,
          past: name === lastStep ? past : [...past, design].slice(-MAX_UNDO_STEPS),
          future: [],
          lastStep: name ?? null,
        });
        return result;
      },

      tryOut: (commands) => {
        const { design } = get();
        const drafted = withDraft(design);
        const result = change(drafted ?? design, commands ?? []);
        set({ preview: commands && result.ok ? result.value : drafted });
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
          return raised.ok && raised.value !== design
            ? { design: raised.value, preview: withDraft(raised.value) }
            : {};
        }),

      setView: (view) => {
        const result = change(get().design, { kind: 'setView', view });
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

      open: (design, fileName, { keptAs, isSaved } = { keptAs: null, isSaved: true }) =>
        set(({ opened }) => ({
          ...withDesign(design, NOTHING),
          draft: null,
          preview: null,
          past: [],
          future: [],
          saved: isSaved ? design : EMPTY_DESIGN,
          fileName,
          keptAs,
          opened: opened + 1,
          dialog: null,
          panel: null,
          opening: null,
          // It was about the design before.
          notice: null,
          switches: withNeeded(DEFAULT_SWITCHES, design),
        })),
      rename: (fileName) => set({ fileName }),
      markSaved: (saved) => set(({ design }) => ({ saved: saved ?? design })),
      setKeptAs: (keptAs) => set({ keptAs }),

      select: (selection) =>
        set(({ mode, design, notice }) => ({
          mode: withSelection(mode, selection, design),
          notice: withoutRefusal(notice),
        })),
      showDialog: (dialog) => set({ dialog }),
      showPanel: (panel) => set(({ design }) => ({ panel: keepPanel(panel, design) })),
      setSwitch: (name, isOn) => {
        const { switches, design } = get();
        const next = withNeeded({ ...switches, [name]: isOn }, design);
        if (next[name] === isOn) set({ switches: next });
        else refuse(switchMessage(name));
      },
      say: (text, tone = 'info', action) =>
        set(({ notice }) => ({ notice: { id: (notice?.id ?? 0) + 1, tone, text, action } })),
      setOpening: (opening) => set({ opening }),
    };
  });
}

const withoutRefusal = (notice: Notice | null): Notice | null => (notice?.isRefusal ? null : notice);

/** null if what it is about is gone. */
const keepPanel = (panel: Panel | null, { palette }: Design): Panel | null =>
  palette.some(({ id }) => id === panel?.def) ? panel : null;

const DEFAULT_SWITCHES: Switches = { planar: true, inferredMotifs: false };

/** What a design uses has to be on. */
function withNeeded(switches: Switches, { palette, groups }: Design): Switches {
  const planar = switches.planar && groups.every(({ nonPlanarJoins }) => nonPlanarJoins.length === 0);
  const inferredMotifs = switches.inferredMotifs || palette.some(({ motif }) => motif.kind === 'infer');
  const isSame = planar === switches.planar && inferredMotifs === switches.inferredMotifs;
  return isSame ? switches : { planar, inferredMotifs };
}
