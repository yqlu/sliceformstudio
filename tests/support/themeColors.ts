import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';

const css = readFileSync('src/editor/theme.css', 'utf8');

export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

/** A color of the theme as a code. There is only one with that name, so that nothing can look different in some places. */
export function themeColor(name: string, mode: Mode): string {
  const [found, ...others] = css.matchAll(new RegExp(`--color-${name}: (.+);`, 'g'));
  expect(others).toEqual([]);
  const value = defined(found?.[1], `color ${name}`);
  const both = /^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/.exec(value);
  const color = both ? both[mode === 'light' ? 1 : 2] : value;
  expect(color).toMatch(/^#[0-9a-f]{6}$/);
  return defined(color, `color ${name}`);
}
