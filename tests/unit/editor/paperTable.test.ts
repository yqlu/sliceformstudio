// The pictures of the table in 3D, and what the code says about them.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { TABLES } from '../../../src/editor/canvas/paper/table.ts';

const pxOf = async (address: string) => {
  const file = fileURLToPath(new URL(`../../..${address.split('?')[0]}`, import.meta.url));
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const at = (x: number, y: number, channel: number) => data[(y * width + x) * 3 + channel] ?? Number.NaN;
  return { width, height, data, at };
};
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

describe.each(Object.entries(TABLES))('the table in %s mode', (_, table) => {
  // Paper gets this color from it, and it is what the table looks like until the picture is there.
  test('has the mean color of its picture', async () => {
    const { data } = await pxOf(table.picture);
    const sums = [0, 0, 0];
    data.forEach((value, i) => {
      sums[i % 3] = (sums[i % 3] ?? 0) + linear(value / 255);
    });
    sums.forEach((sum, channel) => {
      expect(sum / (data.length / 3)).toBeCloseTo(table.mean[channel] ?? Number.NaN, 2);
    });
  });

  test('goes on at the edges of its pictures, so that nobody sees where they begin again', async () => {
    for (const address of [table.picture, table.bumps].filter((one) => one !== null)) {
      const { width, height, at } = await pxOf(address);
      const between = (one: number, other: number) => {
        let sum = 0;
        for (let y = 0; y < height; y++) sum += Math.abs(at(one, y, 1) - at(other, y, 1)) / height;
        return sum;
      };
      const usual = between(width / 2, width / 2 - 1);
      expect(between(0, width - 1)).toBeLessThan(2 * usual + 0.5);
    }
  });
});
