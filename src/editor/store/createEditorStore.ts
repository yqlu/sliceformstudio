import { createStore, type StoreApi } from 'zustand/vanilla';
import { ok, type Result } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import { execute } from '../../core/commands/execute.ts';
import { type Design, EMPTY_DESIGN } from '../../core/model/design.ts';
import { commandMessage, switchMessage } from '../text/messages.ts';
import { type EditorState, type Panel, type Switches, selectionOf } from './editorState.ts';
import { NOTHING, type Selection, withSelection } from './mode.ts';

/** Steps share what didn't change, but each join in a large design makes new lists of all its tiles. */
const MAX_UNDO_STEPS = 200;

export const UNTITLED = 'untitled';

export type EditorStore = StoreApi<EditorState>;

/** `newId` must return a different string each time. */
export function createEditorStore(newId: () => string): EditorStore {
  return createStore<EditorState>()((set, get) => {
    const executeAll = (commands: Command | readonly Command[]): Result<Design, CommandError> => {
      let result: Result<Design, CommandError> = ok(get().design);
      for (const command of 'kind' in commands ? [commands] : commands) {
        if (!result.ok) break;
        result = execute(result.value, command, newId);
      }
      return result;
    };

    /** What has to follow whenever another design takes the place of this one. */
    const withDesign = (design: Design, selection: Selection = selectionOf(get())) => ({
      design,
      preview: null,
      mode: withSelection(get().mode, selection, design),
      panel: keepPanel(get().panel, design),
      switches: withNeeded(get().switches, design),
      lastStep: null,
    });

    return {
      design: EMPTY_DESIGN,
      past: [],
      future: [],
      lastStep: null,
      saved: EMPTY_DESIGN,
      fileName: UNTITLED,
      opened: 0,
      mode: { kind: 'tiles', selection: NOTHING },
      preview: null,
      dialog: null,
      panel: null,
      switches: DEFAULT_SWITCHES,
      notice: null,
      opening: null,

      run: (commands, select, name) => {
        const { design, past, lastStep, say } = get();
        const result = executeAll(commands);
        if (!result.ok) {
          set({ preview: null });
          say(commandMessage(result.error), 'error');
          return result;
        }
        const changed = result.value;
        const next = withDesign(changed, select?.(changed));
        if (changed === design) {
          set({ ...next, lastStep });
          return result;
        }
        const goesOn = name !== undefined && name === lastStep;
        set({
          ...next,
          past: goesOn ? past : [...past, design].slice(-MAX_UNDO_STEPS),
          future: [],
          lastStep: name ?? null,
        });
        return result;
      },

      tryOut: (commands) => {
        const result = executeAll(commands ?? []);
        set({ preview: commands && result.ok ? result.value : null });
        return result;
      },

      setView: (view) => {
        const result = executeAll({ kind: 'setView', view });
        if (result.ok) set({ design: result.value });
      },

      undo: () => {
        const { past, design, future } = get();
        const previous = past.at(-1);
        if (!previous) return;
        set({
          past: past.slice(0, -1),
          future: [design, ...future],
          ...withDesign({ ...previous, view: design.view }),
        });
      },
      redo: () => {
        const { past, design, future } = get();
        const [next, ...later] = future;
        if (!next) return;
        set({ past: [...past, design], future: later, ...withDesign({ ...next, view: design.view }) });
      },

      open: (design, fileName) =>
        set(({ opened }) => ({
          ...withDesign(design, NOTHING),
          past: [],
          future: [],
          saved: design,
          fileName,
          opened: opened + 1,
          dialog: null,
          panel: null,
          opening: null,
          switches: withNeeded(DEFAULT_SWITCHES, design),
        })),
      markSaved: (fileName) => set(({ design }) => ({ saved: design, fileName })),

      select: (selection) => set(({ mode, design }) => ({ mode: withSelection(mode, selection, design) })),
      showDialog: (dialog) => set({ dialog }),
      showPanel: (panel) => set(({ design }) => ({ panel: keepPanel(panel, design) })),
      setSwitch: (name, isOn) => {
        const { switches, design, say } = get();
        const next = withNeeded({ ...switches, [name]: isOn }, design);
        if (next[name] === isOn) set({ switches: next });
        else say(switchMessage(name), 'error');
      },
      say: (text, tone = 'info', action) =>
        set(({ notice }) => ({ notice: { id: (notice?.id ?? 0) + 1, tone, text, action } })),
      setOpening: (opening) => set({ opening }),
    };
  });
}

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
