import { Trash2 } from 'lucide-react';
import type { Design } from '../../core/model/design.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import type { ConstraintKind } from '../../core/optimize/constraint.ts';
import { TARGET_RANGES } from '../../core/optimize/offers.ts';
import { isMet, offBy, type Relation, UNITS, wishIn } from '../../core/optimize/relation.ts';
import { changeRelation, removeRelation } from '../adjusting/list.ts';
import { endHighlight, highlight } from '../canvas/highlights.ts';
import type { Run } from '../store/adjusting.ts';
import { linePickOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { amount, LINE_GONE, RELATION_NAMES, UNIT_SIGNS, WHY_NOT } from '../text/relations.ts';
import { Button } from '../ui/button.tsx';
import { NumberInput } from '../ui/number-input.tsx';

interface RelationRowProps {
  readonly design: Design;
  readonly index: DesignIndex;
  readonly relation: Relation;
  /** The one that its lines have on the canvas. */
  readonly number: number;
  readonly run: Run | null;
}

export function RelationRow({ relation, number, design, index, run }: RelationRowProps) {
  const { id, kind } = relation;
  const isOpen = useEditor((state) => linePickOf(state).open === id);
  const toggle = () => editorStore.getState().pickLines({ picked: [], open: isOpen ? null : id });
  const wish = wishIn(index, relation);
  const off = wish && offBy(design, wish);
  const before = run?.relations.includes(relation) ? wishIn(indexDesign(run.before), relation) : null;
  const was = before && run ? offBy(run.before, before) : null;
  return (
    <li
      onPointerEnter={() => highlight({ kind: 'relation', id })}
      onPointerLeave={() => endHighlight('relation')}
      className={`px-3 py-1.5 ${isOpen ? 'bg-accent-soft' : ''}`}
    >
      <div className="flex min-h-control items-center gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={toggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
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
      <p className="pl-7 text-ink-muted">
        {!off
          ? LINE_GONE
          : off.ok
            ? valueText(kind, off.value, was?.ok ? was.value : null)
            : WHY_NOT.dontCross}
      </p>
      {isOpen && (
        <Button look="quiet" className="ml-4" onClick={() => removeRelation(editorStore, id)}>
          <Trash2 className="size-icon" aria-hidden />
          Remove
        </Button>
      )}
    </li>
  );
}

/** For the field of a relation that needs a number. */
export const targetFieldId = (relation: number): string => `relation-${relation}`;

function valueText(kind: ConstraintKind, off: number, was: number | null): string {
  const now = isMet(kind, off) ? 'Met' : `${amount(kind, off)} off`;
  if (was === null) return now;
  if (isMet(kind, off)) return isMet(kind, was) ? now : `${now}, was ${amount(kind, was)} off`;
  return `${isMet(kind, was) ? 'Met' : amount(kind, was)} → ${now}`;
}
