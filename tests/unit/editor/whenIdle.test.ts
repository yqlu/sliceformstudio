import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { whenIdle } from '../../../src/editor/canvas/paper/whenIdle.ts';

/** In a browser, the page can be busy for longer than the pause. */
let isBusy = false;
let waiting: (() => void)[] = [];
function rest(): void {
  isBusy = false;
  for (const next of waiting.splice(0)) next();
}

beforeEach(() => {
  vi.useFakeTimers();
  [isBusy, waiting] = [false, []];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('requestIdleCallback', (next: () => void) => {
    if (isBusy) return waiting.push(next);
    next();
    return 0;
  });
  vi.stubGlobal('cancelIdleCallback', (id: number) => waiting.splice(id - 1, 1));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what nobody waits for', () => {
  test('is done one part after the other, each in a pause of its own', () => {
    const parts = [vi.fn(), vi.fn()];
    whenIdle(parts);
    const done = () => parts.map(({ mock }) => mock.calls.length);
    expect(done()).toEqual([0, 0]);
    vi.advanceTimersByTime(260);
    expect(done()).toEqual([1, 0]);
    vi.advanceTimersByTime(260);
    expect(done()).toEqual([1, 1]);
    vi.advanceTimersByTime(5000);
    expect(done()).toEqual([1, 1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('waits until the page has time, and until nothing else is on its way', () => {
    const part = vi.fn();
    let isQuiet = false;
    whenIdle([part], () => isQuiet);
    vi.advanceTimersByTime(2000);
    expect(part).not.toHaveBeenCalled();
    [isQuiet, isBusy] = [true, true];
    vi.advanceTimersByTime(2000);
    expect(part).not.toHaveBeenCalled();
    rest();
    expect(part).toHaveBeenCalledOnce();
  });

  test('is dropped when it is stopped, also while it waits for the page', () => {
    const part = vi.fn();
    const stop = whenIdle([part]);
    stop();
    vi.advanceTimersByTime(2000);
    isBusy = true;
    const stopLater = whenIdle([part]);
    vi.advanceTimersByTime(300);
    stopLater();
    rest();
    expect(part).not.toHaveBeenCalled();
  });

  test('is done in a browser that can’t say whether it has time', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
    const part = vi.fn();
    whenIdle([part]);
    vi.advanceTimersByTime(260);
    expect(part).toHaveBeenCalledOnce();
  });
});
