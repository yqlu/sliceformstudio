import { Trash2 } from 'lucide-react';
import type { Design } from '../../core/model/design.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { TARGET_RANGES, WEIGHTS } from '../../core/optimize/offers.ts';
import { offBy, type Relation, UNITS, wishIn } from '../../core/optimize/relation.ts';
import { changeRelation, removeRelation } from '../adjusting/list.ts';
import { rolesOf } from '../adjusting/roles.ts';
import { endHighlight, highlight } from '../canvas/highlights.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import type { Run } from '../store/adjusting.ts';
import { linePickOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { FIRST_MOVED, LINE_GONE, offText, RELATION_NAMES, UNIT_SIGNS, WHY_NOT } from '../text/relations.ts';
import { Button } from '../ui/button.tsx';
import { NumberInput } from '../ui/number-input.tsx';

interface RelationRowProps {
  readonly relation: Relation;
  /** The one that its lines have on the canvas. */
  readonly number: number;
  readonly design: Design;
  /** Of the design. */
  readonly index: DesignIndex;
  /** The run that led to the lines as they are, if there was one. */
  readonly run: Run | null;
  readonly hasWeight: boolean;
}

export function RelationRow({ relation, number, design, index, run, hasWeight }: RelationRowProps) {
  const { id, kind, weight } = relation;
  const isOpen = useEditor((state) => linePickOf(state).open === id);
  const adjusting = useEditor((state) => state.adjusting);
  const toggle = () => editorStore.getState().pickLines({ picked: [], open: isOpen ? null : id, at: null });
  const mark = () => highlight({ kind: 'relation', id });
  const unmark = () => endHighlight('relation');
  const name = `${RELATION_NAMES[kind]}${'target' in relation ? ` ${relation.target}` : ''}`;
  return (
    <li
      onPointerEnter={mark}
      onPointerLeave={unmark}
      onFocus={mark}
      onBlur={unmark}
      className={`px-3 py-1 transition-colors ${isOpen ? 'bg-accent-soft' : 'hover:bg-hover'}`}
    >
      <div className="flex min-h-control items-center gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={`${number}, ${name}`}
          onClick={toggle}
          className="flex min-h-control min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-on-accent text-small">
            {number}
          </span>
          <span className="min-w-0 font-medium">{RELATION_NAMES[kind]}</span>
        </button>
        {'target' in relation && (
          <div className="w-18 shrink-0">
            <NumberInput
              id={targetFieldId(id)}
              label={RELATION_NAMES[kind]}
              value={relation.target}
              range={TARGET_RANGES[relation.kind]}
              unit={UNIT_SIGNS[UNITS[kind]]}
              onChange={(target) => changeRelation(editorStore, id, { target })}
            />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 pb-1 pl-7 text-ink-muted">
        <p>{stateText(relation, design, index, run)}</p>
        {run?.result.firstMoved.includes(id) && run.relations.includes(relation) && <p>{FIRST_MOVED}</p>}
        {isOpen &&
          rolesOf(design, adjusting, relation).map((role, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the first and the second line
            <p key={i} className="text-ink">
              {role}
            </p>
          ))}
        {hasWeight && (
          <div className="flex items-center justify-between gap-2">
            <span aria-hidden>Weight</span>
            <div className="w-18 shrink-0">
              <NumberInput
                label={`Weight of ${number}`}
                value={weight}
                range={WEIGHTS}
                unit="×"
                onChange={(next) => changeRelation(editorStore, id, { weight: next })}
              />
            </div>
          </div>
        )}
        {isOpen && (
          <Button
            look="quiet"
            className="-ml-2.5 self-start text-ink"
            onClick={({ currentTarget }) => {
              const next = afterRow(currentTarget);
              unmark();
              removeRelation(editorStore, id);
              if (next) next.focus();
              else currentViewport()?.focus();
            }}
          >
            <Trash2 className="size-icon" aria-hidden />
            Remove
          </Button>
        )}
      </div>
    </li>
  );
}

/** Where the keyboard goes once this row is gone: to the next one, or to what comes after the list. That goes with the last row. */
function afterRow(button: HTMLElement): HTMLElement | null {
  const row = button.closest('li');
  const list = row?.parentElement;
  if (!row || !list || list.childElementCount === 1) return null;
  return (row.nextElementSibling ?? list.nextElementSibling)?.querySelector('button') ?? null;
}

/** For the field of a relation that needs a number. */
export const targetFieldId = (relation: number): string => `relation-${relation}`;

/** How far off it is now, and how far it was before the last run if that was about it. */
function stateText(relation: Relation, design: Design, index: DesignIndex, run: Run | null): string {
  const wish = wishIn(index, relation);
  if (!wish) return LINE_GONE;
  const off = offBy(design, wish);
  if (!off.ok) return off.error.kind === 'cannotBisect' ? WHY_NOT.dontCross : WHY_NOT.cantBeMeasured;
  const before = run?.relations.includes(relation) ? wishIn(indexDesign(run.before), relation) : null;
  const was = run && before && offBy(run.before, before);
  return offText(relation.kind, off.value, was?.ok ? was.value : null);
}
