import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, type Page } from '@playwright/test';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CORPUS = join(ROOT, 'tests/corpus');
const CAPTURE = join(ROOT, 'tests/recorder/capture.js');
const PORT = Number(process.env.RECORDER_PORT ?? 9107);
const ORIGIN = `http://localhost:${PORT}`;

/** Corpus names look like "gallery/strata". Both folders have an altair, so the folder is part of the name. */
export type DesignName = `${string}/${string}`;

export function corpusNames(): DesignName[] {
  return ['starter', 'gallery', 'extra', 'old'].flatMap((folder) =>
    readdirSync(join(CORPUS, folder))
      .filter((file) => file.endsWith('.slfm'))
      .sort()
      .map((file): DesignName => `${folder}/${file.slice(0, -'.slfm'.length)}`),
  );
}

export const corpusText = (name: DesignName): string => readFileSync(join(CORPUS, `${name}.slfm`), 'utf8');

export interface ConsoleCounts {
  warning: number;
  error: number;
  assert: number;
}

/** One fresh page of the legacy app. */
export class LegacyApp {
  readonly page: Page;
  readonly console: ConsoleCounts = { warning: 0, error: 0, assert: 0 };
  /** Text of the console messages counted above, for debugging. Not recorded. */
  readonly messages: string[] = [];

  private constructor(page: Page) {
    this.page = page;
    page.on('console', (message) => {
      const type = message.type();
      if (type === 'warning' || type === 'error' || type === 'assert') {
        this.console[type]++;
        this.messages.push(`${type}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => {
      this.messages.push(`uncaught: ${error.message}`);
    });
  }

  /**
   * Slider values and colours leak from one loaded file to the next, so every design gets a new page.
   * Copies land at a random offset, so Math.random is a constant.
   */
  static async open(browser: Browser): Promise<LegacyApp> {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    await context.addInitScript(() => {
      Math.random = () => 0.5;
    });
    // Fonts and analytics are not needed, and a recording must not depend on the network.
    await context.route(
      (url) => url.origin !== ORIGIN,
      (route) => route.abort(),
    );
    const page = await context.newPage();
    const app = new LegacyApp(page);
    await page.goto(`${ORIGIN}/app.html`);
    await page.waitForFunction('typeof patternSelectize !== "undefined" && $("#newModal").hasClass("in")');
    await page.addScriptTag({ path: CAPTURE });
    // Blocked requests log errors, which say nothing about the app.
    app.console.warning = app.console.error = app.console.assert = 0;
    app.messages.length = 0;
    return app;
  }

  /** Runs an expression in the page. Results travel as JSON text because the page patches Array.prototype. */
  async read<T>(expression: string): Promise<T> {
    const text = await this.page.evaluate<string>(`JSON.stringify((${expression}))`);
    return JSON.parse(text) as T;
  }

  /** Runs statements in the page. `args` is available as a JSON-safe value. */
  async run(statements: string, args: unknown = null): Promise<void> {
    await this.page.evaluate(`(() => { const args = ${JSON.stringify(args)}; ${statements}\n })()`);
  }

  async load(text: string): Promise<void> {
    await this.run('$("#newModal").modal("hide"); loadFromJson(JSON.parse(args), function () {});', text);
  }

  async openStripView(): Promise<void> {
    await this.run('stripViewClick();');
  }

  async openTileView(): Promise<void> {
    await this.run('tileViewClick();');
  }

  /** The file the app's Save button would download. */
  async save(): Promise<string> {
    const download = this.page.waitForEvent('download');
    await this.run('saveToFileWithTitle("recording.slfm");');
    return readFileSync(await (await download).path(), 'utf8');
  }

  async close(): Promise<void> {
    await this.page.context().close();
  }
}

export interface Session {
  readonly browser: Browser;
  open(): Promise<LegacyApp>;
  close(): Promise<void>;
}

/** Serves the built legacy app from www/ and starts a browser. */
export async function startSession(): Promise<Session> {
  const server = await startServer();
  const browser = await chromium.launch();
  return {
    browser,
    open: () => LegacyApp.open(browser),
    close: async () => {
      await browser.close();
      server.kill();
    },
  };
}

function startServer(): Promise<ChildProcess> {
  const server = spawn(process.execPath, [join(ROOT, 'build/serve.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    let errors = '';
    server.stderr.on('data', (chunk: Buffer) => {
      errors += chunk;
    });
    server.stdout.on('data', (chunk: Buffer) => {
      if (chunk.includes('Serving')) resolve(server);
    });
    server.on('exit', (code) => reject(new Error(`The legacy server stopped (${code}). ${errors}`)));
  });
}

/** Runs `job` for each item with a few pages open at a time. Throws after the rest have finished. */
export async function forEachParallel<T>(
  items: readonly T[],
  limit: number,
  job: (item: T) => Promise<void>,
) {
  const queue = [...items];
  const failures: unknown[] = [];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await job(item);
      } catch (error) {
        failures.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  if (failures.length > 0) throw new AggregateError(failures, `${failures.length} recordings failed`);
}

/** Readable JSON: anything that fits on a line stays on one line. */
export function formatJson(value: unknown, indent = ''): string {
  const flat = JSON.stringify(value) ?? 'null';
  if (typeof value !== 'object' || value === null || indent.length + flat.length <= 110) return flat;
  const inner = `${indent} `;
  if (Array.isArray(value)) {
    return `[\n${value.map((item) => inner + formatJson(item, inner)).join(',\n')}\n${indent}]`;
  }
  const lines = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([key, item]) => `${inner}${JSON.stringify(key)}: ${formatJson(item, inner)}`);
  return `{\n${lines.join(',\n')}\n${indent}}`;
}

export function writeRecording(folder: string, name: string, value: unknown): void {
  const file = join(folder, `${name}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${formatJson(value)}\n`);
  console.log(`wrote ${relative(ROOT, file)}`);
}
