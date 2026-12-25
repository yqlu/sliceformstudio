import { createStore, type StoreApi } from 'zustand/vanilla';
import { defined, type TileDefId } from '../../core/brand.ts';
import type { Command } from '../../core/commands/command.ts';
import type { Design } from '../../core/model/design.ts';
import { sameData } from '../../core/model/sameData.ts';
import type { Motif, TileDef } from '../../core/model/tile.ts';
import { defaultMotif, openingMotif } from '../../core/pattern/parameters.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { commandMessage } from '../text/messages.ts';
import { tileNameIn } from '../text/names.ts';
import { draftMessage } from './messages.ts';
import { problemOf } from './problem.ts';
import {
  type Edited,
  isRedoNext,
  isUndoNext,
  NO_STEPS,
  type Steps,
  stepBack,
  stepOn,
  withStep,
} from './steps.ts';

export type MotifKind = Motif['kind'];

export interface DraftState extends Edited {
  /** The tile as the design has it. */
  readonly def: TileDef;
  /** Shown instead of the motif while someone points at it in the choice of motifs. */
  readonly tried: Motif | null;
}

/** All that is needed to go on with a draft that was left. */
interface Work {
  readonly edited: Edited;
  readonly steps: Steps;
}

type NextFrame = (run: () => void) => void;

/** Opens drafts, and keeps what has to outlive them. */
export class MotifDrafts {
  readonly #store: EditorStore;
  readonly #nextFrame: NextFrame;
  readonly #lastValues = new Map<TileDefId, Map<MotifKind, Motif>>();
  #current: MotifDraft | null = null;
  /** What the panel of a tile goes on with when it opens the next time. */
  readonly #waiting = new Map<TileDefId, Work>();

  constructor(store: EditorStore, nextFrame: NextFrame = (run) => requestAnimationFrame(run)) {
    this.#store = store;
    this.#nextFrame = nextFrame;
  }

  /** null if there is no such tile. */
  open(id: TileDefId): MotifDraft | null {
    const def = defIn(this.#store.getState().design, id);
    if (!def) return null;
    const lastValues = this.#lastValues.get(id) ?? new Map<MotifKind, Motif>();
    this.#lastValues.set(id, lastValues);
    const work = this.#waiting.get(id) ?? { edited: firstEdited(def), steps: NO_STEPS };
    this.#waiting.delete(id);
    this.#current = new MotifDraft(this.#store, def, work, {
      nextFrame: this.#nextFrame,
      lastValues,
      bringBack: (left) => this.#bringBack(id, left),
      waitForRedo: (left) => this.#waitForRedo(id, left),
    });
    return this.#current;
  }

  #bringBack(id: TileDefId, work: Work): void {
    const { design, panel, say, showPanel } = this.#store.getState();
    if (!defIn(design, id)) {
      say(commandMessage({ kind: 'notFound' }), 'error');
    } else if (panel?.def === id) {
      // Whoever has opened the tile again can still go back to what was done there since.
      this.#current?.change(work.edited.motif, null, work.edited.selected);
    } else {
      this.#waiting.set(id, work);
      showPanel({ kind: 'motif', def: id });
    }
  }

  /** Undo took the tile away, and its panel with it. If redo brings the tile back, it goes on with the steps of the panel. */
  #waitForRedo(id: TileDefId, work: Work): void {
    this.#waiting.set(id, work);
    const unsubscribe = this.#store.subscribe(({ design, future, panel, showPanel }) => {
      const isBack = defIn(design, id) !== undefined;
      if (!isBack && isAhead(future, id)) return;
      unsubscribe();
      if (!isBack) this.#waiting.delete(id);
      else if (!panel) showPanel({ kind: 'motif', def: id });
    });
  }
}

interface DraftOptions {
  readonly nextFrame: NextFrame;
  /** The last motif of each kind that this tile had or was offered, so that it comes back when the kind is chosen. */
  readonly lastValues: Map<MotifKind, Motif>;
  readonly bringBack: (work: Work) => void;
  /** Keeps the work until the tile is there again. */
  readonly waitForRedo: (work: Work) => void;
}

/**
 * The motif of a tile while it is being edited. The canvas and the palette show it, but the design only gets it from
 * `apply`. The draft has steps of its own for undo and redo, which take turns with those of the design in the order in
 * which things were done.
 */
export class MotifDraft {
  readonly #store: EditorStore;
  readonly #options: DraftOptions;
  readonly #state: StoreApi<DraftState>;
  #steps: Steps;
  #isFollowing = false;
  #isWaiting = false;
  #pressedAt: number | null = null;

  constructor(store: EditorStore, def: TileDef, { edited, steps }: Work, options: DraftOptions) {
    this.#store = store;
    this.#options = options;
    this.#state = createStore<DraftState>()(() => ({ def, ...edited, tried: null }));
    this.#steps = steps;
    options.lastValues.set(edited.motif.kind, edited.motif);
  }

  get state(): Pick<StoreApi<DraftState>, 'getState' | 'getInitialState' | 'subscribe'> {
    return this.#state;
  }

  /** Shows the draft for as long as the panel is open. Returns a function that ends that. */
  follow(): () => void {
    this.#isFollowing = true;
    this.#publish();
    const { opened } = this.#store.getState();
    const unsubscribe = this.#store.subscribe((state, before) => {
      if (!this.#isFollowing) return;
      // Not compared with `before`: if someone who hears of it first changes something, that is already the new design.
      if (state.opened !== opened) this.#end();
      else if (state.panel?.def !== this.#def.id) this.#left(before.design);
      else if (state.design !== before.design) this.#designChanged(state.design);
    });
    return () => {
      unsubscribe();
      if (this.#isFollowing) this.#end();
    };
  }

  /** The motif that choosing this kind gives. */
  motifOf(kind: MotifKind): Motif {
    const { def, motif } = this.#state.getState();
    if (kind === motif.kind) return motif;
    const { lastValues } = this.#options;
    const last = lastValues.get(kind) ?? defaultMotif(kind, def.shape);
    // The choice of motifs asks for all of them each time it is drawn.
    lastValues.set(kind, last);
    return last;
  }

  /** Shows what choosing this kind would give, or the draft again for null. */
  tryOut(kind: MotifKind | null): void {
    const { motif, tried } = this.#state.getState();
    const next = kind === null || kind === motif.kind ? null : this.motifOf(kind);
    if (next === tried) return;
    this.#state.setState({ tried: next });
    this.#publishSoon();
  }

  choose(kind: MotifKind): void {
    const { motif } = this.#state.getState();
    if (kind === motif.kind) this.tryOut(null);
    else this.change(this.motifOf(kind), null);
  }

  /** `setting` is what the change is about. Without one, it is always a step of its own. */
  change(motif: Motif, setting: string | null, selected: readonly number[] = firstOf(motif)): void {
    const change = { setting, pressedAt: this.#pressedAt };
    this.#steps = withStep(this.#steps, this.#edited, this.#store.getState().design, change);
    this.#goTo({ motif, selected });
  }
  /** Until `release`, all changes of a setting are one step, however long the pointer rests in between. */
  press(): void {
    this.#pressedAt = Date.now();
  }
  release(): void {
    this.#pressedAt = null;
  }

  /** Returns a function that puts everything back as it is now, without leaving a step. */
  remember(): () => void {
    const [edited, steps] = [this.#edited, this.#steps];
    return () => {
      this.#steps = steps;
      this.#goTo(edited);
    };
  }

  /** Not a step for undo. */
  select(selected: readonly number[]): void {
    this.#state.setState({ selected });
  }
  /** Selects one pattern, alone or with those that are selected already. */
  pick(template: number, isAdded: boolean): void {
    const { selected } = this.#state.getState();
    if (!isAdded) this.select([template]);
    else if (!selected.includes(template)) this.select([...selected, template].sort((a, b) => a - b));
  }

  /** Makes the draft part of the design, as one step for undo. False if a strand leaves the tile. */
  apply(): boolean {
    const { design, run, say } = this.#store.getState();
    if (this.#leavesTile) {
      say(draftMessage('cannotApply', tileNameIn(design, this.#def)), 'error');
      return false;
    }
    this.#steps = NO_STEPS;
    run(this.#commandsFor(this.#edited.motif));
    this.#publish();
    return true;
  }

  /** Forgets the changes. */
  cancel(): void {
    this.#steps = NO_STEPS;
    this.#goTo(firstEdited(this.#def));
  }

  get #def(): TileDef {
    return this.#state.getState().def;
  }
  get #edited(): Edited {
    const { motif, selected } = this.#state.getState();
    return { motif, selected };
  }
  get #leavesTile(): boolean {
    return problemOf({ ...this.#def, motif: this.#edited.motif })?.kind === 'leavesTile';
  }
  /** Whether the canvas shows something that the design doesn't have. */
  get #isChanged(): boolean {
    return !sameData(this.#def.motif, this.#edited.motif);
  }
  /** Whether there is something here that someone did and that would be lost. */
  get #isUnsaved(): boolean {
    return this.#steps.past.length > 0 && this.#isChanged;
  }

  #goTo(edited: Edited): void {
    this.#options.lastValues.set(edited.motif.kind, edited.motif);
    this.#state.setState({ ...edited, tried: null });
    this.#publishSoon();
  }

  /** A change to the design itself, or undoing one, can change the tile too. */
  #designChanged(design: Design): void {
    const def = defined(defIn(design, this.#def.id), 'tile of an open panel');
    if (def !== this.#def) {
      this.#state.setState({ def });
      // Whoever has done nothing yet sees what the design has now.
      if (this.#steps.past.length === 0) this.#state.setState(firstEdited(def));
    }
    this.#publish();
  }

  /** Another tile was opened, or the panel was closed. The panel also closes if its tile was deleted from the design `before`. */
  #left(before: Design): void {
    this.#end();
    const { design, future, panel, run, say } = this.#store.getState();
    const { id } = this.#def;
    const name = tileNameIn(before, this.#def);
    const work: Work = { edited: this.#edited, steps: this.#steps };
    // Whoever goes on to another tile keeps what is on the canvas, also if the tile only started with it.
    if (panel ? !this.#isChanged : !this.#isUnsaved) {
      const canRedo = work.steps.future.length > 0 && !defIn(design, id) && isAhead(future, id);
      if (canRedo) this.#options.waitForRedo(work);
      return;
    }
    if (!defIn(design, id)) {
      const def = { ...this.#def, motif: work.edited.motif };
      const bringBack = () => {
        // The tile can be there again, because someone has undone that.
        const isThere = defIn(this.#store.getState().design, id) !== undefined;
        run(isThere ? this.#commandsFor(def.motif) : { kind: 'addTileDef', def });
      };
      say(draftMessage('deleted', name), 'info', { label: 'Bring it back', run: bringBack });
      return;
    }
    if (panel && !this.#leavesTile) {
      run(this.#commandsFor(work.edited.motif));
      say(draftMessage('applied', name));
      return;
    }
    const bringBack = () => this.#options.bringBack(work);
    say(draftMessage(panel ? 'leavesTile' : 'closed', name), 'info', {
      label: 'Bring it back',
      run: bringBack,
    });
  }

  #end(): void {
    this.#isFollowing = false;
    this.#store.getState().setDraft(null);
  }

  #commandsFor(motif: Motif): readonly Command[] {
    const { id } = this.#def;
    const { groups } = this.#store.getState().design;
    const isOnCanvas = groups.some(({ tiles }) => tiles.some(({ def }) => def === id));
    return [
      { kind: 'setMotifs', motifs: [{ def: id, motif }] },
      ...(motif.kind === 'infer' && isOnCanvas ? [{ kind: 'inferMotifs' } as const] : []),
    ];
  }

  /** Once per frame at most. If one takes longer than that to draw, what comes in the meantime is skipped. */
  #publishSoon(): void {
    if (this.#isWaiting) return;
    this.#isWaiting = true;
    this.#options.nextFrame(() => {
      this.#isWaiting = false;
      if (this.#isFollowing) this.#publish();
    });
  }

  #publish(): void {
    const { motif, tried } = this.#state.getState();
    const { design, past, future, setDraft } = this.#store.getState();
    setDraft({
      commands: this.#commandsFor(tried ?? motif),
      unsaved: this.#isUnsaved ? this.#commandsFor(motif) : null,
      undo: isUndoNext(this.#steps, design, past.length) ? () => this.#move(stepBack) : null,
      redo: isRedoNext(this.#steps, design, future.length) ? () => this.#move(stepOn) : null,
      apply: () => !this.#isChanged || this.apply(),
    });
  }

  #move(by: typeof stepBack | typeof stepOn): void {
    const moved = by(this.#steps, this.#edited);
    // The key can come twice within a frame, and then there may be no step left.
    if (!moved) return;
    this.#steps = moved.steps;
    this.#goTo(moved.to);
  }
}

const defIn = ({ palette }: Design, id: TileDefId): TileDef | undefined =>
  palette.find((def) => def.id === id);

/** Whether redo gets to a design that has the tile. */
const isAhead = (future: readonly Design[], id: TileDefId): boolean =>
  future.some((design) => defIn(design, id) !== undefined);

/** A tile without a motif starts with one that suits it. */
function firstEdited({ shape, motif }: TileDef): Edited {
  const first = motif.kind === 'none' ? defaultMotif(openingMotif(shape), shape) : motif;
  return { motif: first, selected: firstOf(first) };
}

const firstOf = (motif: Motif): readonly number[] =>
  motif.kind === 'custom' && motif.templates.length > 0 ? [0] : [];
