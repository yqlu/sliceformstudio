import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// What agents read before they work. Everything in there costs time in every session, so there is only so much room.

/** Characters. Paragraphs are one line each, so lines say nothing. Only raise one of these if the owner of the project agrees. */
const LIMIT = { agents: 8_500, doc: 32_500, allDocs: 93_000 };
const TOO_LONG =
  'is too long. Take out what is wrong by now, what the code or the name of a test says already, and what was tried. ' +
  'AGENTS.md says what belongs where. Don’t raise the limit without asking';

const AGENTS = ['AGENTS.md', 'tests/e2e/AGENTS.md'].filter((file) => existsSync(file));
const DOCS = readdirSync('docs').map((file) => `docs/${file}`);

const read = (file: string): string => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const lengthOf = (file: string): number => read(file).length;

describe('the docs for agents and developers', () => {
  test.each(AGENTS)('%s is short', (file) => {
    expect(lengthOf(file), `${file} ${TOO_LONG}`).toBeLessThanOrEqual(LIMIT.agents);
  });

  test.each(DOCS)('%s is short', (file) => {
    expect(lengthOf(file), `${file} ${TOO_LONG}`).toBeLessThanOrEqual(LIMIT.doc);
  });

  test('are short together, so that a new file is no way around that', () => {
    const all = DOCS.map(lengthOf).reduce((sum, length) => sum + length, 0);
    expect(all, `docs ${TOO_LONG}`).toBeLessThanOrEqual(LIMIT.allDocs);
  });

  const files = ['src', 'tests', 'tools', 'docs']
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: 'utf8' }).map(
        (file) => `/${folder}/${file.replaceAll('\\', '/')}`,
      ),
    )
    .concat(readdirSync('.').flatMap((file) => (/\.(ts|md)$/.test(file) ? `/${file}` : [])));
  const code = files
    .filter((file) => /\.(tsx?|css|astro)$/.test(file) && !file.endsWith('/docs.test.ts'))
    .map((file) => readFileSync(`.${file}`, 'utf8'))
    .join('\n');

  test.each([...AGENTS, ...DOCS])('%s only names what is there', (file) => {
    const names = [...read(file).matchAll(/`([^`\n]+?)\/?`/g)].map(([, name = '']) => name);
    const isPath = (name: string) =>
      /^[\w./-]+\.(tsx?|css|md|astro)$/.test(name) || /^(src|tests|tools|docs)\/[\w/-]+$/.test(name);
    const isInCode = (name: string) => /^[A-Za-z]+[A-Z_]\w*$/.test(name);
    const missing = names.filter(
      (name) =>
        (isPath(name) && !files.some((path) => path.endsWith(`/${name}`))) ||
        (isInCode(name) && !new RegExp(`\\b${name}\\b`).test(code)),
    );
    expect(missing, `${file} names something that is gone or has another name now`).toEqual([]);
  });

  test('are there if a comment points to them', () => {
    const named = new Set([...code.matchAll(/\bdocs\/[\w-]+\.md\b/g)].map(([name]) => name));
    expect([...named].filter((name) => !DOCS.includes(name))).toEqual([]);
  });
});
