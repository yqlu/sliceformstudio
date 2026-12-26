// Every run that was recorded in the old app, clicked together here by hand. It has to end at least as well.
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { withMotifs } from '../../src/core/optimize/adjust.ts';
import { constraintValue, DEFAULT_WEIGHTS } from '../../src/core/optimize/evaluate.ts';
import { FOR_ONE_LINE, FOR_TWO_LINES } from '../../src/core/optimize/offers.ts';
import { asConstraint, offBy, pointsOfWish, pointsOn, wishesIn } from '../../src/core/optimize/relation.ts';
import { isSeen } from '../../src/editor/adjusting/inCrop.ts';
import { RELATION_NAMES } from '../../src/editor/text/relations.ts';
import { designAt } from '../support/legacyOptimizer.ts';
import { LegacyDesign, type RecordedRun, unwrap } from '../support/optimize.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { openSaved } from '../support/savedFile.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { LinesTool } from './support/linesTool.ts';
import { expect, test } from './support/test.ts';

const { runs, constructed } = recordedScenario<{
  readonly runs: readonly RecordedRun[];
  readonly constructed: readonly RecordedRun[];
}>('optimize-constraints');
const video = recordedScenario<{
  readonly design: string;
  readonly runs: readonly Omit<RecordedRun, 'name' | 'design'>[];
}>('optimize-video');

/** The search ends when a round gains less than this, so smaller differences are chance. */
const ROUNDING = 0.001;
const RARE = new Set(
  [...FOR_ONE_LINE, ...FOR_TWO_LINES].flatMap(({ kind, isRare }) => (isRare ? [kind] : [])),
);

type Run = Pick<RecordedRun, 'constraints' | 'after'>;

/** Sets up a recorded run and starts it. Returns the design as it is on the screen then. */
async function clickThrough(
  editor: EditorPage,
  tool: LinesTool,
  design: Design,
  run: Run,
  legacy: LegacyDesign,
) {
  const { relations, choices } = legacy.task(run.constraints, design);
  const wishes = wishesIn(design, relations);
  for (const [i, { wish }] of wishes.entries()) {
    for (const segment of wish.segments) await tool.pick(design, segment);
    if (RARE.has(wish.kind)) await tool.column.getByRole('button', { name: 'More' }).click();
    await tool.offer(RELATION_NAMES[wish.kind]).click();
    if ('target' in wish) {
      const field = tool
        .row(i + 1)
        .getByRole('textbox')
        .first();
      await expect(field).toBeFocused();
      await field.fill(String(wish.target));
      await field.press('Enter');
    }
  }
  for (const [i, { wish }] of wishes.entries()) {
    const { following, helping } = pointsOfWish(design, wish);
    if (following.length === 0) continue;
    await tool.rowButton(i + 1).click();
    for (const variable of [...following, ...helping]) {
      const key = JSON.stringify(variable);
      const { mayMove } = defined(
        choices.find((choice) => JSON.stringify(choice.variable) === key),
        'choice',
      );
      const segment = defined(
        wish.segments.find((line) => pointsOn(design, line).some((point) => JSON.stringify(point) === key)),
        'line',
      );
      await tool.setPoint(design, segment, variable, mayMove);
    }
    await tool.rowButton(i + 1).click();
  }
  await tool.run();
  const weighted = wishes.flatMap(({ wish }, i) =>
    wish.weight === DEFAULT_WEIGHTS[wish.kind] ? [] : [[i, wish.weight] as const],
  );
  if (weighted.length > 0) {
    // They only matter now that the relations have turned out to contradict each other.
    for (const [i, weight] of weighted) {
      await tool
        .row(i + 1)
        .getByRole('textbox', { name: `Weight of ${i + 1}` })
        .fill(String(weight));
      await tool
        .row(i + 1)
        .getByRole('textbox', { name: `Weight of ${i + 1}` })
        .press('Enter');
    }
    await tool.run();
  }
  const { text } = await downloadBy(editor.page, () => editor.button('Save').click());
  const saved = openSaved(text);
  const motifs = saved.palette.map(({ motif }, i) => ({
    def: defined(design.palette[i], 'definition').id,
    motif,
  }));
  const made = withMotifs(design, motifs);
  const free = choices.flatMap(({ variable, mayMove }) => (mayMove ? [variable] : []));
  wishesIn(made, relations).forEach(({ wish }, i) => {
    const wanted = run.after?.each[i];
    if (typeof wanted !== 'number') return;
    const value = unwrap(constraintValue(made, asConstraint(wish, free)));
    expect(value, `relation ${i + 1}, recorded ${wanted}`).toBeLessThanOrEqual(wanted + ROUNDING);
  });
  return made;
}

for (const run of [...runs, ...constructed]) {
  test(run.name, async ({ editor }) => {
    const text = run.slfm ?? corpusText(run.design);
    const legacy = new LegacyDesign(text);
    await editor.openText(text);
    const { relations } = legacy.task(run.constraints);
    const lines = wishesIn(legacy.design, relations).flatMap(({ wish }) => wish.segments);
    // The old app offered what a crop cuts off too. Here, somebody who wants that turns the crop off first.
    if (!lines.every((line) => isSeen(indexDesign(legacy.design), line))) {
      await editor.page.getByRole('checkbox', { name: 'Crop' }).click();
    }
    const tool = new LinesTool(editor);
    await tool.open();
    await clickThrough(editor, tool, legacy.design, run, legacy);
  });
}

test('the five runs of the video, one after another on the same design', async ({ editor }) => {
  const text = corpusText(video.design);
  const legacy = new LegacyDesign(text);
  let { design } = legacy;
  await editor.openText(text);
  const tool = new LinesTool(editor);
  await tool.open();
  let recorded = design;
  for (const run of video.runs) {
    design = await clickThrough(editor, tool, design, run, legacy);
    const variables = run.outcome.variables.map((variable) => legacy.variable(variable));
    recorded = designAt(recorded, variables, run.outcome.applied);
    // As in the video, where the list begins anew each time.
    for (const _ of run.constraints) {
      await tool.rowButton(1).click();
      await tool.row(1).getByRole('button', { name: 'Remove' }).click();
    }
    await expect(tool.list).toBeHidden();
  }
  // No run has taken back what the ones before it did. Later runs move some of their lines a little, here as in the old app.
  for (const [i, { constraints }] of video.runs.entries()) {
    const { relations } = legacy.task(constraints);
    const [mine, theirs] = [design, recorded].map((made) =>
      wishesIn(made, relations).map(({ wish }) => unwrap(offBy(made, wish))),
    );
    mine?.forEach((off, k) => {
      expect(off, `run ${i + 1}, relation ${k + 1}`).toBeLessThan((theirs?.[k] ?? 0) + 0.2);
    });
  }
});
