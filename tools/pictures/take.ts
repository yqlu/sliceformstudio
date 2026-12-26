// Takes the pictures and clips of the app that the pages show. Each one is a scene in tools/pictures/scenes.
//
//   npm run pictures                       all of them, into src/site/pictures
//   npm run pictures -- docs               those of one page
//   npm run pictures -- docs/crop home     single ones, by the beginning of their names

import { mkdir, readdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { type Browser, chromium } from '@playwright/test';
import { dev } from 'astro';
import sharp from 'sharp';
import { EditorPage } from '../../tests/e2e/support/editorPage.ts';
import { film } from './film.ts';
import { Hand, showMouse } from './hand.ts';
import { type Box, boxOf, type Scene } from './scene.ts';
import { isDrawn, watch } from './settled.ts';

const OUT = 'src/site/pictures';
/** So many scenes play side by side. */
const AT_ONCE = 5;

async function allScenes(): Promise<readonly Scene[]> {
  const files = await readdir(new URL('scenes', import.meta.url));
  const modules: { readonly SCENES: readonly Scene[] }[] = await Promise.all(
    files.map((file) => import(`./scenes/${file}`)),
  );
  return modules.flatMap(({ SCENES }) => SCENES);
}

async function play(scene: Scene, browser: Browser, baseURL: string): Promise<string> {
  const context = await browser.newContext({
    baseURL,
    viewport: scene.window ?? { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    // Everything is at its place at once.
    reducedMotion: 'reduce',
  });
  if (scene.clip) await context.addInitScript(showMouse);
  const page = await context.newPage();
  const isSettled = watch(page);
  const editor = new EditorPage(page);
  await open(editor, scene);
  await isSettled();
  await scene.before?.(editor);
  await isSettled();
  const part = await wholePx(scene, editor);
  const file = `${OUT}/${scene.name}`;
  await mkdir(dirname(file), { recursive: true });

  const png = await page.screenshot({ clip: part });
  // Drawings and text with fine lines in color: this looks the same and takes half as much as WebP.
  await sharp(png).avif({ quality: 45, chromaSubsampling: '4:4:4', effort: 6 }).toFile(`${file}.avif`);
  let written = `${file}.avif`;
  if (scene.clip) {
    const clip = film(`${file}.webm`);
    const hand = new Hand(page, async () => {
      await isDrawn(page);
      await clip.add(await page.screenshot({ clip: part, type: 'jpeg', quality: 95 }));
    });
    await scene.clip(hand, editor);
    await clip.finish();
    written = `${file}.webm`;
  }
  await context.close();
  if (editor.complaints.length > 0) throw new Error(`${scene.name}: ${editor.complaints.join('\n')}`);
  return written;
}

async function open(editor: EditorPage, scene: Scene): Promise<void> {
  if (!scene.open) return editor.open();
  if ('gallery' in scene.open) return editor.open(scene.open.gallery);
  await editor.open();
  await editor.button(scene.open.tiling).click();
}

/** Pictures can't end in the middle of a px, and nothing outside the window can be in them. */
async function wholePx({ part, window }: Scene, editor: EditorPage): Promise<Box> {
  const { width, height } = window ?? { width: 1280, height: 800 };
  const wanted = await part?.(editor);
  if (!wanted) return { x: 0, y: 0, width, height };
  const box = 'boundingBox' in wanted ? await boxOf(wanted) : wanted;
  const [left, top] = [Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y))];
  const [right, bottom] = [
    Math.min(width, Math.ceil(box.x + box.width)),
    Math.min(height, Math.ceil(box.y + box.height)),
  ];
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const wanted = process.argv.slice(2);
const scenes = (await allScenes()).filter(
  ({ name }) => !wanted.length || wanted.some((part) => name.startsWith(part)),
);
if (!scenes.length) throw new Error(`No scene begins with ${wanted.join(' or ')}`);

const server = await dev({
  logLevel: 'error',
  server: { port: 4390 },
  // In a git worktree, the packages are outside of the project.
  vite: { server: { fs: { strict: false } } },
});
const browser = await chromium.launch();
try {
  const url = `http://localhost:${server.address.port}/`;
  // The first time, the server is still getting things ready and loads the page again when it is done.
  const page = await browser.newPage();
  await page.goto(`${url}app.html`, { waitUntil: 'networkidle' });
  await page.close();
  let total = 0;
  const failed: string[] = [];
  // Clips take longest, so nothing has to wait for one in the end.
  const waiting = scenes.toSorted((a, b) => Number(!a.clip) - Number(!b.clip));
  const playNext = async (): Promise<void> => {
    const scene = waiting.shift();
    if (!scene) return;
    try {
      const file = await play(scene, browser, url);
      const { size } = await stat(file);
      total += size;
      console.log(`${file}  ${Math.round(size / 1000)} kB`);
    } catch (error) {
      // The others may still work, and whoever changes the app wants to know about all that don't.
      failed.push(scene.name);
      console.error(`${scene.name} failed: ${error instanceof Error ? error.message : error}`);
    }
    await playNext();
  };
  await Promise.all(Array.from({ length: AT_ONCE }, playNext));
  console.log(`${scenes.length - failed.length} in total, ${Math.round(total / 1000)} kB`);
  if (failed.length > 0) {
    console.error(`These failed and are as they were: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.stop();
}
