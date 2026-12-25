import { Plus, Trash2 } from 'lucide-react';
import type { CustomTemplate } from '../../core/model/tile.ts';
import { edgePairs } from '../../core/pattern/customTemplate.ts';
import { Button } from '../ui/button.tsx';
import { Checkbox } from '../ui/checkbox.tsx';
import { LABEL } from '../ui/field.ts';

interface PatternListProps {
  readonly templates: readonly CustomTemplate[];
  readonly selected: readonly number[];
  /** Of the tile. */
  readonly sides: number;
  readonly onSelect: (selected: readonly number[]) => void;
  readonly onAdd: () => void;
  readonly onDelete: () => void;
}

/** A click on a name selects only that pattern. The boxes select several, to change them together. */
export function PatternList({ templates, selected, sides, onSelect, onAdd, onDelete }: PatternListProps) {
  const toggle = (number: number, isOn: boolean) => {
    const next = isOn ? [...selected, number] : selected.filter((other) => other !== number);
    // Without any, there would be nothing left to change.
    if (next.length > 0) onSelect(next.toSorted((a, b) => a - b));
  };
  return (
    <section aria-label="Patterns" className="flex flex-col gap-1">
      <header className="flex items-center gap-1">
        <h3 className={`flex-1 ${LABEL}`}>Patterns</h3>
        <Button look="quiet" onClick={onAdd}>
          <Plus className="size-icon" aria-hidden />
          Add
        </Button>
        <Button look="quiet" onClick={onDelete} disabled={templates.length === 0} focusableWhenDisabled>
          <Trash2 className="size-icon" aria-hidden />
          Delete
        </Button>
      </header>
      {templates.length === 0 && (
        <p className="text-ink-muted">The tile stays empty. Add a pattern to draw something in it.</p>
      )}
      <ul>
        {templates.map(({ edges }, i) => {
          const isSelected = selected.includes(i);
          const count = edgePairs(edges, sides).length;
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: patterns have no name but their number
              key={i}
              className={`flex items-center gap-2 rounded-control pl-2 ${isSelected ? 'bg-accent-soft' : 'hover:bg-hover'}`}
            >
              {templates.length > 1 && (
                <Checkbox
                  label={`Change pattern ${i + 1} too`}
                  isOn={isSelected}
                  onChange={(isOn) => toggle(i, isOn)}
                />
              )}
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect([i])}
                className="flex min-h-control flex-1 items-center justify-between gap-2 pr-2 text-left"
              >
                Pattern {i + 1}
                <span className="text-ink-muted">{count === 1 ? '1 strand' : `${count} strands`}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
