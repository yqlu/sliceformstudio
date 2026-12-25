import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

const count = (folder: string) =>
  readdirSync(new URL(`../corpus/${folder}/`, import.meta.url)).filter((name) => name.endsWith('.slfm'))
    .length;

test('the design corpus is complete', () => {
  expect(count('starter')).toBe(19);
  expect(count('gallery')).toBe(30);
});
