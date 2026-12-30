import { shapeEdges } from '../../core/model/shape.ts';
import type { CustomTemplate, Motif, TemplateSymmetry, TileShape } from '../../core/model/tile.ts';
import { moveTemplateStart, withControlPointCount } from '../../core/pattern/customTemplate.ts';
import { addedTemplate } from '../../core/pattern/newTemplate.ts';
import { TEMPLATE_PARAMETERS } from '../../core/pattern/parameters.ts';
import { Disclosure } from '../ui/disclosure.tsx';
import { FIELDS } from '../ui/field.ts';
import { RadioGroup } from '../ui/radio-group.tsx';
import { SliderField } from '../ui/slider-field.tsx';
import { EdgeFields } from './EdgeFields.tsx';
import { PatternList } from './PatternList.tsx';
import { edgesSummary, offsetsSummary } from './summaries.ts';
import { changeRule, changeTemplates, shared, toList, toRule } from './templates.ts';

const SYMMETRIES: readonly {
  readonly value: TemplateSymmetry;
  readonly label: string;
  readonly help: string;
}[] = [
  {
    value: 'mirrorExtend',
    label: 'Mirror symmetry by extending rays',
    help: 'Both halves go on until they meet',
  },
  {
    value: 'mirrorTruncate',
    label: 'Mirror symmetry by truncating rays',
    help: 'A straight line joins both halves',
  },
  { value: 'none', label: 'Not mirrored', help: 'A straight line leads to the last edge' },
];

/** The parts of the settings that can be folded up. */
export type Section = 'edges' | 'offsets';

interface CustomFieldsProps {
  readonly shape: TileShape;
  readonly templates: readonly CustomTemplate[];
  readonly selected: readonly number[];
  readonly openSections: readonly Section[];
  readonly onToggle: (section: Section, isOpen: boolean) => void;
  readonly onSelect: (selected: readonly number[]) => void;
  readonly onChange: (motif: Motif, setting: string | null, selected: readonly number[]) => void;
}

/**
 * The patterns of a Custom motif, and the settings of those that are selected. What makes the most difference comes first,
 * and what a first pattern doesn't need is folded up.
 */
export function CustomFields(props: CustomFieldsProps) {
  const { shape, templates, selected, openSections, onToggle, onSelect, onChange } = props;
  const sides = shapeEdges(shape).length;
  const chosen = templates.filter((_, i) => selected.includes(i));

  const setTemplates = (next: readonly CustomTemplate[], setting: string | null, select = selected) =>
    onChange({ kind: 'custom', templates: next }, setting, select);
  const change = (setting: string | null, to: (template: CustomTemplate) => CustomTemplate) =>
    setTemplates(changeTemplates(templates, selected, to), setting);
  const deleteSelected = () => {
    const left = templates.filter((_, i) => !selected.includes(i));
    const next = Math.min(selected[0] ?? 0, left.length - 1);
    setTemplates(left, null, left.length > 0 ? [next] : []);
  };
  return (
    <>
      <PatternList
        templates={templates}
        selected={selected}
        sides={sides}
        onSelect={onSelect}
        onAdd={() => setTemplates([...templates, addedTemplate(shape)], null, [templates.length])}
        onDelete={deleteSelected}
      />
      {chosen.length > 0 && (
        <>
          <SliderField
            label="Control handles"
            value={shared(chosen, ({ controlPoints }) => controlPoints.length)}
            range={TEMPLATE_PARAMETERS.controlPoints}
            onChange={(count) => change('controlPoints', (it) => withControlPointCount(shape, it, count))}
            help="Drag them in the drawing. All copies follow"
          />
          <RadioGroup
            label="Symmetry"
            value={shared(chosen, ({ symmetry }) => symmetry)}
            onChange={(symmetry) => change(null, (it) => ({ ...it, symmetry }))}
            options={SYMMETRIES}
          />
          <div>
            <Disclosure
              title="Edges"
              summary={edgesSummary(chosen, sides)}
              isOpen={openSections.includes('edges')}
              onToggle={(isOpen) => onToggle('edges', isOpen)}
            >
              <EdgeFields
                // Another selection has nothing to do with what was typed for this one.
                key={selected.join()}
                edges={chosen.map(({ edges }) => edges)}
                sides={sides}
                onKind={(kind) => change(null, (it) => (kind === 'every' ? toRule : toList)(shape, it))}
                onRule={(rule) => change(Object.keys(rule).join(), (it) => changeRule(shape, it, rule))}
                onList={(edges) => change('list', (it) => moveTemplateStart(shape, it, { edges }))}
              />
            </Disclosure>
            <Disclosure
              title="Offsets"
              summary={offsetsSummary(chosen)}
              isOpen={openSections.includes('offsets')}
              onToggle={(isOpen) => onToggle('offsets', isOpen)}
            >
              <div className={FIELDS}>
                <SliderField
                  label="Start offset"
                  value={shared(chosen, ({ startOffset }) => startOffset)}
                  range={TEMPLATE_PARAMETERS.startOffset}
                  onChange={(startOffset) =>
                    change('startOffset', (it) => moveTemplateStart(shape, it, { startOffset }))
                  }
                  help="How far from the middle of its first edge a strand starts"
                />
                <SliderField
                  label="End offset"
                  value={shared(chosen, ({ endOffset }) => endOffset)}
                  range={TEMPLATE_PARAMETERS.endOffset}
                  onChange={(endOffset) => change('endOffset', (it) => ({ ...it, endOffset }))}
                  help="How far from the middle of its last edge it ends"
                />
              </div>
            </Disclosure>
          </div>
        </>
      )}
    </>
  );
}
