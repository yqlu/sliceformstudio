import { useEffect, useState } from 'react';
import type { ParameterRange } from '../../core/model/parameterRange.ts';
import type { CustomTemplate } from '../../core/model/tile.ts';
import { typedPairs } from '../../core/pattern/typedEdges.ts';
import { FIELDS } from '../ui/field.ts';
import { RadioGroup } from '../ui/radio-group.tsx';
import { SliderField } from '../ui/slider-field.tsx';
import { TextField } from '../ui/text-field.tsx';
import { typedPairsMessage } from './messages.ts';
import { type EdgeRule, pairsText, shared } from './templates.ts';

type Edges = CustomTemplate['edges'];

interface EdgeFieldsProps {
  /** Those of the selected patterns. */
  readonly edges: readonly Edges[];
  /** Of the tile. */
  readonly sides: number;
  readonly onKind: (kind: Edges['kind']) => void;
  readonly onRule: (change: Partial<EdgeRule>) => void;
  readonly onList: (edges: Edges) => void;
}

/** Which edges the strands connect. */
export function EdgeFields({ edges, sides, onKind, onRule, onList }: EdgeFieldsProps) {
  const kind = shared(edges, (some) => some.kind);
  const rules = edges.flatMap((some) => (some.kind === 'every' ? [some] : []));
  const lists = edges.flatMap((some) => (some.kind === 'manual' ? [pairsText(some.pairs)] : []));
  return (
    <>
      <RadioGroup
        label="Edges to connect"
        value={kind}
        onChange={onKind}
        options={[
          { value: 'every', label: 'By a rule' },
          { value: 'manual', label: 'From a list' },
        ]}
      />
      {kind === 'every' && <RuleFields rules={rules} sides={sides} onChange={onRule} />}
      {kind === 'manual' && (
        <ListField text={shared(lists, (list) => list)} sides={sides} onChange={onList} />
      )}
    </>
  );
}

interface RuleFieldsProps {
  readonly rules: readonly EdgeRule[];
  readonly sides: number;
  readonly onChange: (change: Partial<EdgeRule>) => void;
}

function RuleFields({ rules, sides, onChange }: RuleFieldsProps) {
  const range = (min: number, max: number): ParameterRange => ({ initial: min, min, max, step: 1 });
  return (
    <div className={FIELDS}>
      <SliderField
        label="Span"
        value={shared(rules, ({ span }) => span)}
        range={range(1, sides - 1)}
        onChange={(span) => onChange({ span })}
        help="How many edges further each strand ends"
      />
      <SliderField
        label="Interval"
        value={shared(rules, ({ interval }) => interval)}
        range={range(1, sides)}
        onChange={(interval) => onChange({ interval })}
        help="1 starts a strand at every edge, 2 at every second one"
      />
      <SliderField
        label="First edge"
        value={shared(rules, ({ start }) => start)}
        range={range(0, sides - 1)}
        onChange={(start) => onChange({ start })}
        help="Where to start counting. The drawing shows the numbers"
      />
    </div>
  );
}

/** ms without a key before a mistake is pointed out. */
const PAUSE = 800;

interface ListFieldProps {
  /** null if the patterns have different lists. */
  readonly text: string | null;
  readonly sides: number;
  readonly onChange: (edges: Edges) => void;
}

function ListField({ text, sides, onChange }: ListFieldProps) {
  /** `text` is the list that it led to. If there is another one by now, what was typed is out of date. */
  const [typed, setTyped] = useState<{ readonly value: string; readonly text: string | null } | null>(null);
  const [isPaused, setPaused] = useState(false);
  const value = typed && typed.text === text ? typed.value : null;
  const result = value === null ? null : typedPairs(value, sides);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each key starts the wait again
  useEffect(() => {
    setPaused(false);
    const timer = setTimeout(() => setPaused(true), PAUSE);
    return () => clearTimeout(timer);
  }, [value]);

  const type = (next: string) => {
    const read = typedPairs(next, sides);
    const isList = read.ok && read.value.kind === 'manual';
    setTyped({ value: next, text: isList ? pairsText(read.value.pairs) : text });
    if (isList) onChange(read.value);
  };
  return (
    <TextField
      label="List of edges"
      value={value ?? text ?? ''}
      placeholder={text === null ? 'Mixed' : '[[0,1],[2,3]]'}
      onChange={type}
      onBlur={() => setPaused(true)}
      error={result && !result.ok && isPaused ? typedPairsMessage(result.error, sides) : null}
      help="The first and the last edge of each strand. [[0,1],[3,2,true]] flips the second one."
      spellCheck={false}
      autoComplete="off"
    />
  );
}
