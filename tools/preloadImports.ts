import { readFile, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';

/**
 * Names in each page all files that its scripts import. Otherwise a browser only learns of them once it has a script, and
 * asks for them one round trip later.
 */
export function preloadImports(): AstroIntegration {
  /** Which files each file of the site imports at once. */
  const imports = new Map<string, readonly string[]>();
  const withImports = (files: Iterable<string>): ReadonlySet<string> => {
    const all = new Set(files);
    // A set also goes through what is added on the way.
    for (const file of all) for (const imported of imports.get(file) ?? []) all.add(imported);
    return all;
  };
  return {
    name: 'preload-imports',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'preload-imports',
                // Before this, there can still be files in it that nobody needs in the end.
                writeBundle(_, bundle) {
                  for (const file of Object.values(bundle)) {
                    if (file.type === 'chunk') imports.set(file.fileName, file.imports);
                  }
                },
              },
            ],
          },
        });
      },
      'astro:build:done': async ({ assets }) => {
        for (const file of [...assets.values()].flat()) {
          if (!file.pathname.endsWith('.html')) continue;
          const html = await readFile(file, 'utf8');
          const scripts = [...html.matchAll(/(?:component|renderer)-url="\/([^"]+)"/g)];
          const links = [...withImports(scripts.map(([, script = '']) => script))].map(
            (script) => `<link rel="modulepreload" href="/${script}">`,
          );
          await writeFile(file, html.replace('</head>', `${links.join('')}</head>`));
        }
      },
    },
  };
}
