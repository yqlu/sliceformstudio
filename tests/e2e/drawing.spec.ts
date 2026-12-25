import { degrees, radians, tileDefId } from '../../src/core/brand.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { EMPTY_DESIGN } from '../../src/core/model/design.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { corpusText } from '../support/recordings.ts';
import { expect, test } from './support/test.ts';

test('a tile in the palette is turned like its definition', async ({ editor }) => {
  const square = (id: string, turn: number): TileDef => ({
    id: tileDefId(id),
    shape: { kind: 'regular', sides: 4 },
    motif: { kind: 'hankin', angle: degrees(45), offset: 0 },
    turn: radians(turn),
  });
  await editor.openText(
    saveDesign({ ...EMPTY_DESIGN, palette: [square('straight', 0), square('turned', Math.PI / 4)] }),
  );
  const widths = await editor.palette
    .locator('[aria-pressed] svg > path:first-child')
    .evaluateAll((outlines) => outlines.map((outline) => outline.getBoundingClientRect().width));
  expect(widths[0]).toBeCloseTo(50, 0);
  expect(widths[1]).toBeCloseTo(50 * Math.SQRT2, 0);
});

test('tiles with strands of their own show those, and all others share the ones of their definition', async ({
  editor,
}) => {
  await editor.openText(corpusText('old/5star_infer_v02'));
  const strands = editor.canvas.locator('[data-group] > g:last-child');
  const lengths = await strands
    .locator('path')
    .evaluateAll((paths) => paths.map((path) => path.getAttribute('d')?.length ?? 0));
  expect(lengths).toHaveLength(5);
  expect(Math.min(...lengths)).toBeGreaterThan(20);
  await expect(strands.locator('use')).toHaveCount(11);
});

test('moving a group doesn’t draw it again', async ({ editor }) => {
  await editor.open('girih_ii');
  const strands = await editor.canvas.locator('[data-group] > g:last-child').elementHandle();
  const changes = await strands?.evaluateHandle((element) => {
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((more) => records.push(...more));
    observer.observe(element, { attributes: true, childList: true, subtree: true });
    return records;
  });
  const { middle } = await editor.tile(0);
  await editor.drag(middle, { x: middle.x + 50, y: middle.y });
  await expect(editor.button('Undo')).toBeEnabled();
  expect(await changes?.evaluate((records) => records.length)).toBe(0);
});
