import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { noticeOf, noticesOf } from '../../tools/licenses.ts';

/** The packages that our files import, except for Astro, which only has its script in the site. */
function importedPackages(ending = /\.(tsx?|astro|css)$/): ReadonlySet<string> {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => ending.test(file));
  const paths = files.flatMap((file) =>
    [
      ...readFileSync(join('src', file), 'utf8').matchAll(
        /^(?:import|\} from|@import)\b[^'"\n]*['"]([^.'"][^'"]*)['"]/gm,
      ),
    ].map(([, path = '']) => path),
  );
  const names = paths.map((path) => path.split('/', path.startsWith('@') ? 2 : 1).join('/'));
  return new Set(names.filter((name) => name !== 'astro' && !name.startsWith('node:')));
}

/** Their folders, and those of all packages that they need. */
function foldersOf(names: Iterable<string>): ReadonlySet<string> {
  const folders = new Set<string>();
  const add = (name: string, from: string): void => {
    const file = findPackageJSON(name, from);
    if (!file) throw new Error(`${name} isn’t installed`);
    if (folders.has(dirname(file))) return;
    folders.add(dirname(file));
    const { dependencies = {} } = JSON.parse(readFileSync(file, 'utf8'));
    for (const needed of Object.keys(dependencies)) add(needed, file);
  };
  for (const name of names) add(name, import.meta.url);
  return folders;
}

const folders = foldersOf(importedPackages());
const moduleIn = (folder: string) => `${folder.replaceAll('\\', '/')}/index.js`;
const all = noticesOf([...folders].map(moduleIn));

test('every package that can get into the site has a notice', () => {
  expect(folders.size).toBeGreaterThan(30);
  for (const folder of folders) {
    const { name, text } = noticeOf(folder);
    // Not only the name of a license.
    expect(text, name).toMatch(/copyright/i);
    expect(text.length, name).toBeGreaterThan(500);
    expect(all).toContain(`\n${name}\n`);
    expect(all).toContain(text);
  }
});

test('the packages are those of the app, and those that they need', () => {
  for (const name of ['react', 'lucide-react', 'zod', 'd3-zoom', 'scheduler', 'd3-ease', '@floating-ui/dom'])
    expect(all).toMatch(new RegExp(`^${name} \\d`, 'm'));
  // Only the old app has it.
  expect(all).not.toMatch(/^jquery /m);
});

test('style sheets import nothing but Tailwind and the font, because the build doesn’t notice what else is in them', () => {
  expect(importedPackages(/\.css$/)).toEqual(new Set(['tailwindcss', '@fontsource-variable/ibm-plex-sans']));
});

test('packages with the same text share it', () => {
  expect(all.match(/^Copyright \(c\) Meta Platforms/gm)).toHaveLength(1);
  expect(all).toMatch(/^react \S+\nreact-dom \S+\nscheduler /m);
});

test('a notice names everybody whose work is in the package', () => {
  const noticeOfPackage = (name: string) =>
    noticeOf(dirname(findPackageJSON(name, import.meta.url) ?? '')).text;
  for (const words of ['Angus Johnson', 'Boost Software License - Version 1.0', 'Tom Wu'])
    expect(noticeOfPackage('clipper-lib')).toContain(words);
  for (const words of ['Lucide Icons and Contributors', 'Cole Bemis'])
    expect(noticeOfPackage('lucide-react')).toContain(words);
  expect(noticeOfPackage('d3-ease')).toContain('Robert Penner');
  expect(noticeOfPackage('class-variance-authority')).toContain('END OF TERMS AND CONDITIONS');
});

test('what is in the site without a module of its own has a notice too', () => {
  const always = noticesOf([]);
  expect(always).toMatch(/^astro \d/m);
  expect(always).toMatch(/^tailwindcss \d/m);
  expect(always).toMatch(/^@fontsource-variable\/ibm-plex-sans \d/m);
  const helpers = noticesOf([
    '\0vite/preload-helper.js',
    '\0rolldown/runtime.js',
    join(process.cwd(), 'package.json'),
  ]);
  expect(helpers).toMatch(/^vite \d/m);
  // There can be another one, which Astro has but doesn't bundle with.
  const bundler = findPackageJSON('rolldown', findPackageJSON('vite', import.meta.url)) ?? '';
  expect(helpers).toContain(`\nrolldown ${JSON.parse(readFileSync(bundler, 'utf8')).version}\n`);
  // Without the licenses of what Vite itself is made with.
  expect(helpers.length - always.length).toBeLessThan(10_000);
});

describe('a package without a license', () => {
  let folder = '';
  beforeAll(() => {
    folder = join(mkdtempSync(join(tmpdir(), 'licenses-')), 'node_modules', '@some', 'thing');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'package.json'), '{ "name": "@some/thing", "version": "1.2.3" }');
  });
  afterAll(() => rmSync(join(folder, '../../..'), { recursive: true }));

  test('stops the build', () => {
    const module = `${moduleIn(folder)}?commonjs-module`;
    expect(() => noticesOf([module])).toThrow('tools/licenses/@some/thing.txt');
    writeFileSync(join(folder, 'LICENSE'), '\n');
    expect(() => noticesOf([module])).toThrow('@some/thing is in the site');
    writeFileSync(join(folder, 'LICENSE'), 'Copyright Somebody\r\n');
    expect(noticesOf([module])).toMatch(/^@some\/thing 1\.2\.3\n-+\n\nCopyright Somebody\n/m);
  });

  test('also stops it if nobody knows where a module is from', () => {
    expect(() => noticesOf(['\0somewhere/helper.js'])).toThrow('somewhere');
    expect(() => noticesOf(['\0virtual:some:thing'])).toThrow('virtual:some:thing');
  });
});
