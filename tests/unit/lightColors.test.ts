import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { onlyLight } from '../../tools/lightColors.ts';

const theme = readFileSync('src/editor/theme.css', 'utf8');

test('browsers that don’t know light-dark() get the light color of every color with two values', () => {
  const light = onlyLight(theme);
  const [condition = '', colors = ''] = light.split(/\) \{(.*)/s);
  expect(condition).toBe('@supports not (color: light-dark(red, red)');
  expect(colors).not.toContain('light-dark(');
  const names = [...theme.matchAll(/(--[\w-]+): light-dark\(/g)].map(([, name = '']) => name);
  expect(names.length).toBeGreaterThan(20);
  expect([...colors.matchAll(/(--[\w-]+):/g)].map(([, name]) => name)).toEqual(names);
  expect(colors).toContain('--color-canvas: #ffffff;');
  expect(colors).toContain('--color-backdrop: rgb(24 33 47 / 0.32);');
});

test('no color with two values is a part of something else, where that would not see it', () => {
  const uses = theme.match(/light-dark\(/g)?.length ?? 0;
  // The comment at the beginning has the name too.
  expect(onlyLight(theme).match(/--[\w-]+:/g)).toHaveLength(
    uses - (theme.match(/light-dark\(\)/g)?.length ?? 0),
  );
});

test('it reads what Tailwind makes smaller, and says what it can’t read', () => {
  expect(onlyLight(':root{--a:light-dark(#fff,#14181f);--b:light-dark(#0000,#7d899b)}')).toContain(
    '--a:#fff; --b:#0000 }',
  );
  expect(onlyLight(':root { --a: #fff }')).toBe('');
  expect(() => onlyLight(':root { --a: light-dark(a(b(c)), d) }')).toThrow('--a');
});
