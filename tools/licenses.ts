import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import type { AstroIntegration } from 'astro';

/**
 * The pages and style sheets have copies of these, which the bundler doesn't list: Astro's script that starts the app, the
 * styles that Tailwind begins with, and the font.
 */
const OUTSIDE_SCRIPTS = ['astro', 'tailwindcss', '@fontsource-variable/ibm-plex-sans'];

const LICENSE_FILE = /^(licen[cs]e|copying|notice)/i;

interface Notice {
  /** With the version. */
  readonly name: string;
  readonly text: string;
}

/** Of the package in this folder. Those that come without a license file have their notice in tools/licenses. */
export function noticeOf(folder: string): Notice {
  const { name, version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const files = readdirSync(folder).filter((file) => LICENSE_FILE.test(file));
  const ours = join(import.meta.dirname, 'licenses', `${name}.txt`);
  const paths = files.length > 0 ? files.map((file) => join(folder, file)) : [ours].filter(existsSync);
  const text = paths
    .map((path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n'))
    .join('\n\n')
    // Vite goes on with the licenses of everything that it uses itself, which is 100 kB and none of it is in the site.
    .replace(/^# Licenses of bundled dependencies$.*/ms, '')
    .replace(/^\s*\n/, '')
    .trimEnd();
  if (!text) {
    throw new Error(
      `${name} is in the site but has no license file. Write its notice into tools/licenses/${name}.txt`,
    );
  }
  return { name: `${name} ${version}`, text };
}

/** Vite bundles the site, so if a package is there in two versions, it is the one that Vite uses. */
const VITE = findPackageJSON('vite', import.meta.url) ?? import.meta.url;

function folderNamed(name: string): string {
  let found: string | undefined;
  try {
    found = findPackageJSON(name, VITE);
  } catch {}
  if (!found) throw new Error(`Nothing says which package ${name} is from, so its license is unknown`);
  return dirname(found);
}

/** The folder of the package that a module of the bundler is from, or null if it is our own. */
function folderOf(module: string): string | null {
  const path = module.replace('\0', '').replaceAll('\\', '/');
  const [, folder] = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path) ?? [];
  if (folder) return folder;
  if (existsSync(path.replace(/\?.*/, ''))) return null;
  // What a package adds by itself starts with its name, such as vite/preload-helper.js.
  return folderNamed(/^(?:@[^/]+\/)?[^/]+/.exec(path)?.[0] ?? path);
}

/** The notices of all packages that these modules of the bundler are from. Those with the same text share it. */
export function noticesOf(modules: Iterable<string>): string {
  const folders = new Set(OUTSIDE_SCRIPTS.map(folderNamed));
  for (const module of modules) {
    const folder = folderOf(module);
    if (folder) folders.add(folder);
  }
  const names = new Map<string, Set<string>>();
  for (const { name, text } of [...folders].map(noticeOf)) {
    names.set(text, (names.get(text) ?? new Set()).add(name));
  }
  const line = '-'.repeat(80);
  const entries = [...names]
    .map(([text, sharing]) => `${line}\n${[...sharing].sort().join('\n')}\n${line}\n\n${text}\n`)
    .sort();
  // The mark at the beginning says that it is UTF-8. Without it, browsers get names such as Claudéric wrong.
  return `\uFEFFSliceform Studio contains code, icons and the font from these packages.\n\n${entries.join('\n')}`;
}

/** Writes licenses.txt, because most licenses ask that their text goes along with every copy. */
export const licenses = (): AstroIntegration => ({
  name: 'licenses',
  hooks: {
    'astro:config:setup': ({ updateConfig }) => {
      updateConfig({
        vite: {
          plugins: [
            {
              name: 'licenses',
              generateBundle: {
                // After this, Astro moves small scripts into the pages.
                order: 'pre',
                handler(_, bundle) {
                  if (this.environment.name !== 'client') return;
                  const modules = Object.values(bundle)
                    .flatMap((file) => (file.type === 'chunk' ? Object.entries(file.modules) : []))
                    .filter(([, { renderedLength }]) => renderedLength > 0)
                    .map(([module]) => module);
                  this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: noticesOf(modules) });
                },
              },
            },
          ],
        },
      });
    },
  },
});
