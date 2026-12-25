import { expect, test } from 'vitest';
import { timeAgo } from '../../../src/editor/text/time.ts';

const NOW = new Date(2026, 5, 15, 12).getTime();
const MINUTE = 60_000;

test.each([
  [-5, 'just now'],
  [0.9, 'just now'],
  [1, '1 minute ago'],
  [59.9, '59 minutes ago'],
  [60, '1 hour ago'],
  [23.9 * 60, '23 hours ago'],
  [24 * 60, 'yesterday'],
  [6 * 24 * 60, '6 days ago'],
  [7 * 24 * 60, 'on June 8, 2026'],
])('%d minutes are %s', (minutes, text) => {
  expect(timeAgo(NOW - minutes * MINUTE, NOW)).toBe(text);
});
