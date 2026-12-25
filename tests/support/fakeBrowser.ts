import { vi } from 'vitest';

/** Like localStorage, but with as little room as a test needs. Methods aren't among its own keys, as in a browser. */
export class FakeStorage {
  readonly #room: number;
  constructor(characters = Number.POSITIVE_INFINITY) {
    this.#room = characters;
  }
  getItem(key: string): string | null {
    const value: unknown = Reflect.get(this, key);
    return typeof value === 'string' ? value : null;
  }
  setItem(key: string, value: string): void {
    const others = Object.entries(this).filter(([other]) => other !== key);
    const used = others.reduce((sum, [name, text]) => sum + name.length + text.length, key.length);
    if (used + value.length > this.#room) throw new DOMException('No room left', 'QuotaExceededError');
    Reflect.set(this, key, value);
  }
  removeItem(key: string): void {
    Reflect.deleteProperty(this, key);
  }
}

/** Like navigator.locks, but nobody waits for a lock that is taken. */
export class FakeLocks {
  /** Names. Those that a test adds belong to another tab. */
  readonly held: string[] = [];
  async request(name: string, _: unknown, hold: () => Promise<void>): Promise<void> {
    await Promise.resolve();
    if (this.held.includes(name)) throw new DOMException('Timed out', 'TimeoutError');
    this.held.push(name);
    await hold();
    this.held.splice(this.held.indexOf(name), 1);
  }
  async query() {
    return { held: this.held.map((name) => ({ name })) };
  }
}

/** The parts of a browser that keeping designs needs. */
export function fakeBrowser(storage = new FakeStorage()) {
  const locks = new FakeLocks();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { locks });
  return { window, document, storage, locks };
}

/** What a browser does where a page may not store anything: touching localStorage is an error already. */
export function blockStorage(): void {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => {
      throw new DOMException('Access is denied', 'SecurityError');
    },
  });
}
