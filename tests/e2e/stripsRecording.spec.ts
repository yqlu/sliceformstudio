// The same clicks and drags lead to the same lists as in the legacy app.
import { defined, hexColor } from '../../src/core/brand.ts';
import { colorName } from '../../src/editor/tracing/swatches.ts';
import { type RecordedColors, withoutRepetition } from '../support/recordedColors.ts';
import { corpusText, recordedScenario, type XY } from '../support/recordings.ts';
import { ColorList, type ListedColor } from './support/colorList.ts';
import { downloadBy } from './support/files.ts';
import { switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';

interface Step {
  readonly do: {
    readonly kind: string;
    readonly design?: string;
    readonly color?: string;
    /** [group, strip] */
    readonly strips?: readonly XY[];
    /** [color, place among its strips] */
    readonly from?: XY;
    readonly to?: XY;
    readonly at?: XY | number;
  };
  readonly after?: { readonly colors?: RecordedColors };
}

const nameOf = (hex: string): string => colorName(defined(hexColor(hex), 'color'));
/** What the list shows instead. There is only one group, and strips count from 1 now. */
const listedAs = (colors: RecordedColors): readonly ListedColor[] =>
  withoutRepetition(colors).map(({ hex, strips }) => [nameOf(hex), ...strips.map(([, strip]) => strip + 1)]);

test('painting, dragging, recoloring and taking colors off', async ({ editor }) => {
  const { sidebar } = recordedScenario<{ readonly sidebar: { readonly steps: readonly Step[] } }>('paint');
  const list = new ColorList(editor);
  /** What is painted, with all colors open. */
  const listed = async (): Promise<readonly ListedColor[]> => {
    const names = (await list.counts()).flatMap(
      (card) => /^(?!Not painted)(.*), \d+ strips?$/.exec(card)?.[1] ?? [],
    );
    for (const [name, ...strips] of await list.listed()) {
      if (names.includes(name) && strips.length === 0) await list.caret(name).click();
    }
    return (await list.listed()).filter(([name]) => names.includes(name));
  };
  const colorAt = async (place: number): Promise<ListedColor> =>
    defined((await listed())[place], `color ${place}`);
  const stripAt = async ([color, place]: XY): Promise<number> =>
    Number(defined((await colorAt(color))[place + 1], 'strip'));
  const showStrips = async () => {
    await switchTo(editor.page, 'Strips');
    await list.region.waitFor();
  };

  let file = '';
  let compared = 0;
  for (const [i, { do: action, after }] of sidebar.steps.entries()) {
    const { kind, color = '', strips = [], from = [0, 0], to = [0, 0], at = 0 } = action;
    await test.step(`${i} ${kind}`, async () => {
      switch (kind) {
        case 'open':
          return editor.openText(corpusText(defined(action.design, 'design')));
        case 'openStripView':
          return showStrips();
        case 'openTileView':
          return switchTo(editor.page, 'Tiles');
        case 'paint':
          await list.pickBrush(nameOf(color));
          return list.paint(...strips.map(([, strip]) => strip + 1));
        case 'dragStrip': {
          const [name] = await colorAt(to[0]);
          await list.lift(await stripAt(from));
          await list.overPlace(name, to[1]);
          return editor.page.mouse.up();
        }
        case 'unassignStrip':
          return list.cross(await stripAt(typeof at === 'number' ? [0, 0] : at)).click();
        case 'recolorGroup': {
          await list.pencil((await colorAt(Number(at)))[0]).click();
          return list.choose(nameOf(color));
        }
        case 'resetAll':
          return list.takeOffAll.click();
        case 'save':
          ({ text: file } = await downloadBy(editor.page, () => editor.button('Save').click()));
          return;
        case 'reopenSavedFile':
          return editor.openText(file, 'saved');
        default:
          throw new Error(`Unknown step ${kind}`);
      }
    });
    if (!after?.colors) continue;
    const wanted = listedAs(after.colors);
    const isReopened = file !== '' && kind === 'openStripView';
    // The recorded file has the strips of a color that was there twice in another order.
    const inOrder = ([name, ...own]: ListedColor) => [name, ...(isReopened ? own.toSorted() : own)];
    await expect
      .poll(async () => (await listed()).map(inOrder), `step ${i}, ${kind}`)
      .toEqual(wanted.map(inOrder));
    compared++;
  }
  expect(compared).toBe(21);
});
