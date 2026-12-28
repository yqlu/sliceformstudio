// The worker beside the page that makes the paper for 3D and its light. The page only orders and shows it.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Rgb } from '../../../src/core/paper/paperLight.ts';
import { paperOf } from '../../../src/core/paper/paperStrips.ts';
import { traceDesign } from '../../../src/core/trace/traceDesign.ts';
import type { Delivery, Lifted, Order } from '../../../src/editor/canvas/paper/worker.ts';
import { openExact } from '../../support/compare.ts';

const design = openExact('starter/hexagons');
const strips = paperOf(design, traceDesign(design));
const [WHITE, RED]: [Rgb, Rgb] = [
  [0.9, 0.9, 0.9],
  [0.8, 0.06, 0.04],
];
const shining = (color = WHITE, height = 20) => ({ height, colors: strips.map(() => color), table: WHITE });
const buildOf = (id: number): Order => ({
  ...{ kind: 'build', id, strips, thickness: 0.42, extension: 15 },
  lamp: { around: 2.2, up: 0.95, share: 0.45 },
  ...shining(),
});
const lift = (key: string, ...numbers: readonly number[]): Order => {
  const unpainted = { strips: [], color: WHITE };
  const lifted: Lifted = { key, strips: numbers, others: WHITE, unpainted };
  return { kind: 'lift', lifted, isThere: false };
};

let delivered: Delivery[] = [];
const kinds = () => delivered.map(({ kind, id }) => `${kind} ${id}`);
const order = (...orders: readonly Order[]) => {
  for (const data of orders) self.onmessage?.({ data } as MessageEvent<Order>);
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  delivered = [];
  vi.stubGlobal('self', { onmessage: null, postMessage: (delivery: Delivery) => delivered.push(delivery) });
  await import('../../../src/editor/canvas/paper/worker.ts');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('it delivers the paper first, and then the light on it', () => {
  order(buildOf(1));
  expect(kinds()).toEqual([]);
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 1', 'light 1']);
  const [paper, light] = delivered;
  if (paper?.kind !== 'paper' || light?.kind !== 'light') throw new Error('Something else');
  expect(light.light).toHaveLength(paper.mesh.strip.length * 3);
  expect(paper.free).toHaveLength(paper.mesh.strip.length);
});

test('other colors and another height only need light', () => {
  order(buildOf(1));
  vi.runAllTimers();
  order({ kind: 'light', id: 2, ...shining(RED) });
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 1', 'light 1', 'light 2']);
  const [, before, after] = delivered;
  expect(after).not.toMatchObject({ light: before && 'light' in before ? before.light : null });
});

test('of many orders in a row, it only does the last one', () => {
  order(buildOf(1), buildOf(2), { kind: 'light', id: 3, ...shining(RED) }, buildOf(4));
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 4', 'light 4']);
});

test('paper has the number of its own order, also if there is one for other colors by then', () => {
  order(buildOf(1), { kind: 'light', id: 2, ...shining(RED) });
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 1', 'light 2']);
});

test('the light for lifted strips comes at once, but waits for as long as a slider moves', () => {
  order(buildOf(1));
  vi.runAllTimers();
  order(lift('a', 0));
  vi.advanceTimersByTime(1);
  expect(delivered.at(-1)).toMatchObject({ kind: 'aloft', key: 'a' });
  delivered = [];
  for (let id = 2; id < 6; id++) {
    order({ kind: 'light', id, ...shining(WHITE, 20 + id) });
    vi.advanceTimersByTime(50);
  }
  expect(kinds()).toEqual(['light 2', 'light 3', 'light 4', 'light 5']);
  vi.runAllTimers();
  expect(kinds().slice(4)).toEqual(['aloft 5']);
});

test('nothing is worked out for strips that went back, or whose light is there', () => {
  order(buildOf(1));
  vi.runAllTimers();
  delivered = [];
  order(lift('a', 0), { kind: 'lift', lifted: null, isThere: false });
  vi.runAllTimers();
  order({ ...lift('a', 0), isThere: true } as Order);
  vi.runAllTimers();
  expect(kinds()).toEqual([]);
});

test('strips of new paper aren’t lifted because others with these numbers were', () => {
  order(buildOf(1), lift('a', 0));
  vi.runAllTimers();
  delivered = [];
  order(buildOf(2));
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 2', 'light 2']);
});

test('a picture gets the indirect light of what can be seen, once that is worked out', () => {
  order(buildOf(1), { kind: 'indirect' });
  vi.runAllTimers();
  expect(kinds()).toEqual(['paper 1', 'light 1', 'indirect 1']);
  order(lift('a', 0), { kind: 'indirect' });
  vi.runAllTimers();
  expect(kinds().slice(3)).toEqual(['aloft 1', 'indirect 1']);
  const [plain, lifted] = delivered.flatMap((one) => (one.kind === 'indirect' ? [one.light] : []));
  expect(lifted).toHaveLength(plain?.length ?? 0);
  expect(lifted).not.toEqual(plain);
});
