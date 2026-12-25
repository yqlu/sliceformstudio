import { beforeEach, expect, test } from 'vitest';
import { LatestOnly } from '../../../src/editor/strips/latestOnly.ts';

let frames: (() => void)[];
let taken: number[];
let steps: LatestOnly;
beforeEach(() => {
  frames = [];
  taken = [];
  steps = new LatestOnly((run) => frames.push(run));
});
const take = (...values: readonly number[]) => {
  for (const value of values) steps.take(() => taken.push(value));
};
/** Never more than one is asked for at a time. */
const nextFrame = () => {
  expect(frames).toHaveLength(1);
  frames.shift()?.();
};

test('the first step is taken at once', () => {
  take(1);
  expect(taken).toEqual([1]);
});

test('then the last one of each frame is, and all others are skipped', () => {
  take(1, 2, 3);
  nextFrame();
  expect(taken).toEqual([1, 3]);
  take(4);
  nextFrame();
  take(5, 6);
  nextFrame();
  expect(taken).toEqual([1, 3, 4, 6]);
});

test('what comes in during a long step is one step, also if a frame begins before it is handed over', () => {
  take(1);
  nextFrame();
  take(2, 3, 4);
  nextFrame();
  expect(taken).toEqual([1, 4]);
});

test('after a quiet frame, the next one is taken at once again, and no frames are asked for', () => {
  take(1);
  nextFrame();
  nextFrame();
  expect(frames).toHaveLength(0);
  take(2);
  expect(taken).toEqual([1, 2]);
});

test('a step can lead to another one', () => {
  steps.take(() => {
    taken.push(1);
    take(2);
  });
  nextFrame();
  expect(taken).toEqual([1, 2]);
});
