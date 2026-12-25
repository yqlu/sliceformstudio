import { createStore, type StoreApi } from 'zustand/vanilla';
import { defined, type TileDefId } from '../../core/brand.ts';
import type { Command } from '../../core/commands/command.ts';
import type { Design } from '../../core/model/design.ts';
import { sameData } from '../../core/model/sameData.ts';
import type { Motif, TileDef } from '../../core/model/tile.ts';
import { defaultMotif, openingMotif } from '../../core/pattern/parameters.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { sameContent } from '../store/editorState.ts';
import { commandMessage } from '../text/messages.ts';
import { draftMessage } from './messages.ts';
import { problemOf } from './problem.ts';

export type MotifKind = Motif['kind'];

export interface DraftState {
  /** The tile as the design has it. */
  readonly def: TileDef;
  /** What Apply makes of it. */
  readonly motif: Motif;
  /** The patterns of a Custom motif that the settings are for, by their place in the list. */
  readonly selected: readonly number[];
  /** Shown instead while someone points at it in the choice of motifs. */
  readonly tried: Motif | null;
}

type Changed = Pick<DraftState, 'motif' | 'selected'>;

/** One step for undo or redo. */
interface Step {
  /** What the step goes back or on to. */
  readonly to: Changed;
  /** The design at the time of the change. If it is another one by now, that was changed later. */
  readonly on: Design;
  /** Changes of the same setting right after each other are one step. */
  readonly setting: string | null;
  readonly at: number;
}

interface Work extends Changed {
  readonly past: readonly Step[];
  readonly future: readonly Step[];
}

/** ms between two changes of the same setting that still count as one. */
const SAME_STEP = 1000;
const MAX_STEPS = 200;

type NextFrame = (run: () => void) => void;

/** Everything about motifs that has to outlive a panel. */
export class MotifDrafts {
  readonly #store: EditorStore;
  readonly #nextFrame: NextFrame;
  readonly #lastValues = new Map<TileDefId, Map<MotifKind, Motif>>();
  /** Work that a message offered to bring back, for the panel that is about to open. */
  #broughtBack: { readonly def: TileDefId; readonly work: Work } | null = null;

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
    const work = this.#broughtBack?.def === id ? this.#broughtBack.work : freshWork(def);
    return new MotifDraft(this.#store, def, work, {
      nextFrame: this.#nextFrame,
      lastValues,
      onFollow: () => {
        this.#broughtBack = null;
      },
      bringBack: (left) => {
        this.#broughtBack = { def: id, work: left };
        this.#store.getState().showPanel({ kind: 'motif', def: id });
      },
    });
  }
}

interface DraftOptions {
  readonly nextFrame: NextFrame;
  /** The last motif of each kind that this tile had, so that it comes back when the kind is chosen again. */
  readonly lastValues: Map<MotifKind, Motif>;
  readonly onFollow: () => void;
  readonly bringBack: (work: Work) => void;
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
  #past: readonly Step[];
  #future: readonly Step[];
  #isFollowing = false;
  #isWaiting = false;

  constructor(
    store: EditorStore,
    def: TileDef,
    { motif, selected, past, future }: Work,
    options: DraftOptions,
  ) {
    this.#store = store;
    this.#options = options;
    this.#state = createStore<DraftState>()(() => ({ def, motif, selected, tried: null }));
    [this.#past, this.#future] = [past, future];
    options.lastValues.set(motif.kind, motif);
  }

  get state(): Pick<StoreApi<DraftState>, 'getState' | 'getInitialState' | 'subscribe'> {
    return this.#state;
  }

  /** Shows the draft for as long as the panel is open. Returns a function that ends that. */
  follow(): () => void {
    this.#options.onFollow();
    this.#isFollowing = true;
    this.#publish();
    const unsubscribe = this.#store.subscribe((state, before) => {
      if (!this.#isFollowing) return;
      if (state.opened !== before.opened) this.#end();
      else if (state.panel?.def !== this.#def.id) this.#left();
      else if (!sameContent(state.design, before.design)) this.#designChanged(state.design);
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
    return this.#options.lastValues.get(kind) ?? defaultMotif(kind, def.shape);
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

  /** `setting` is what the change is about. null always makes a step of its own. */
  change(motif: Motif, setting: string | null, selected: readonly number[] = firstOf(motif)): void {
    const { design } = this.#store.getState();
    const [last, at] = [this.#past.at(-1), Date.now()];
    const isSameStep =
      setting !== null &&
      last?.setting === setting &&
      at - last.at < SAME_STEP &&
      sameContent(last.on, design);
    const step: Step = isSameStep ? { ...last, at } : { to: this.#changed, on: design, setting, at };
    this.#past = [...(isSameStep ? this.#past.slice(0, -1) : this.#past), step].slice(-MAX_STEPS);
    this.#future = [];
    this.#goTo({ motif, selected });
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
    if (this.#problem?.kind === 'leavesTile') {
      this.#store.getState().say(draftMessage('cannotApply', this.#def.shape), 'error');
      return false;
    }
    [this.#past, this.#future] = [[], []];
    this.#store.getState().run(this.#commandsFor(this.#changed.motif));
    this.#publish();
    return true;
  }

  /** Forgets the changes. */
  cancel(): void {
    [this.#past, this.#future] = [[], []];
    this.#goTo(freshWork(this.#def));
  }

  get #def(): TileDef {
    return this.#state.getState().def;
  }
  get #changed(): Changed {
    const { motif, selected } = this.#state.getState();
    return { motif, selected };
  }
  get #problem() {
    const { def, motif } = this.#state.getState();
    return problemOf({ ...def, motif });
  }
  /** Whether there is something here that someone did and that would be lost. */
  get #isUnsaved(): boolean {
    const { def, motif } = this.#state.getState();
    return this.#past.length > 0 && !sameData(def.motif, motif);
  }

  #goTo(changed: Changed): void {
    this.#options.lastValues.set(changed.motif.kind, changed.motif);
    this.#state.setState({ ...changed, tried: null });
    this.#publishSoon();
  }

  /** A change to the design itself, or undoing one, can change the tile too. */
  #designChanged(design: Design): void {
    const def = defined(defIn(design, this.#def.id), 'tile of an open panel');
    if (def !== this.#def) {
      const { motif, selected } = freshWork(def);
      // Whoever has done nothing yet sees what the design has now.
      const changed = this.#past.length === 0 && !sameData(motif, this.#changed.motif);
      this.#state.setState({ def, ...(changed ? { motif, selected } : {}) });
    }
    this.#publish();
  }

  /** Another tile was opened, or the panel was closed. The panel also closes if its tile was deleted. */
  #left(): void {
    const { design, panel, say } = this.#store.getState();
    const def = this.#def;
    const work: Work = { ...this.#changed, past: this.#past, future: this.#future };
    this.#end();
    if (!this.#isUnsaved) return;
    if (!defIn(design, def.id)) {
      say(draftMessage('deleted', def.shape), 'info', {
        label: 'Bring it back',
        run: () => this.#store.getState().run({ kind: 'addTileDef', def: { ...def, motif: work.motif } }),
      });
      return;
    }
    const isForOtherTile = panel !== null;
    if (isForOtherTile && this.#problem?.kind !== 'leavesTile') {
      this.#store.getState().run(this.#commandsFor(work.motif));
      say(draftMessage('applied', def.shape));
      return;
    }
    say(draftMessage(isForOtherTile ? 'leavesTile' : 'closed', def.shape), 'info', {
      label: 'Bring it back',
      run: () => {
        if (defIn(this.#store.getState().design, def.id)) this.#options.bringBack(work);
        else this.#store.getState().say(commandMessage({ kind: 'notFound' }), 'error');
      },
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
    const isLatest = (step: Step | undefined, others: number) =>
      step !== undefined && (others === 0 || sameContent(step.on, design));
    setDraft({
      commands: this.#commandsFor(tried ?? motif),
      isUnsaved: this.#isUnsaved,
      undo: isLatest(this.#past.at(-1), past.length) ? () => this.#undo() : null,
      redo: isLatest(this.#future[0], future.length) ? () => this.#redo() : null,
      apply: () => this.#isUnsaved && this.apply(),
    });
  }

  // There can be no step any more if the key is pressed twice within a frame.
  #undo(): void {
    const step = this.#past.at(-1);
    if (!step) return;
    this.#past = this.#past.slice(0, -1);
    this.#future = [{ ...step, to: this.#changed }, ...this.#future];
    this.#goTo(step.to);
  }
  #redo(): void {
    const [step, ...later] = this.#future;
    if (!step) return;
    this.#future = later;
    this.#past = [...this.#past, { ...step, to: this.#changed }];
    this.#goTo(step.to);
  }
}

const defIn = ({ palette }: Design, id: TileDefId): TileDef | undefined =>
  palette.find((def) => def.id === id);

/** A tile without a motif starts with one that suits it. */
function freshWork({ shape, motif }: TileDef): Work {
  const first = motif.kind === 'none' ? defaultMotif(openingMotif(shape), shape) : motif;
  return { motif: first, selected: firstOf(first), past: [], future: [] };
}

const firstOf = (motif: Motif): readonly number[] =>
  motif.kind === 'custom' && motif.templates.length > 0 ? [0] : [];
