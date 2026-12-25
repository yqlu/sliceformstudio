import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, test } from 'vitest';

type Imports = ReadonlyMap<string, readonly string[]>;

/** The files that each file in a folder imports by a relative path, types included. All paths start at `src`. */
function importsIn(folder: string): Imports {
  const files = readdirSync(`src/${folder}`, { recursive: true, encoding: 'utf8' })
    .map((file) => posix.join(folder, file.replaceAll('\\', '/')))
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.d.ts'));
  return new Map(
    files.map((file) => {
      const found = readFileSync(`src/${file}`, 'utf8').matchAll(/(?: from |import\()'(\.[^']+)'/g);
      return [file, [...found].map(([, path = '']) => posix.join(posix.dirname(file), path))];
    }),
  );
}

/** One way round from a node back to itself, or null. */
function findCircle(graph: ReadonlyMap<string, Iterable<string>>): readonly string[] | null {
  const done = new Set<string>();
  const visit = (node: string, path: readonly string[]): readonly string[] | null => {
    if (path.includes(node)) return [...path.slice(path.indexOf(node)), node];
    if (done.has(node)) return null;
    for (const next of graph.get(node) ?? []) {
      const circle = visit(next, [...path, node]);
      if (circle) return circle;
    }
    done.add(node);
    return null;
  };
  for (const node of graph.keys()) {
    const circle = visit(node, []);
    if (circle) return circle;
  }
  return null;
}

function foldersOf(
  imports: Imports,
  folderOf: (file: string) => string = posix.dirname,
): ReadonlyMap<string, ReadonlySet<string>> {
  const folders = new Map<string, Set<string>>();
  for (const [file, imported] of imports) {
    const folder = folderOf(file);
    const others = folders.get(folder) ?? new Set();
    for (const other of imported.map(folderOf)) if (other !== folder) others.add(other);
    folders.set(folder, others);
  }
  return folders;
}

const core = importsIn('core');
const editor = importsIn('editor');

describe('imports in the core', () => {
  test('never go in circles between files', () => {
    expect([...core.values()].flat().length).toBeGreaterThan(200);
    expect(findCircle(core)).toBeNull();
  });

  test('never go in circles between folders', () => {
    expect(foldersOf(core).size).toBeGreaterThan(8);
    expect(findCircle(foldersOf(core))).toBeNull();
  });

  test('stay in the core', () => {
    expect([...core.values()].flat().filter((file) => !file.startsWith('core/'))).toEqual([]);
  });
});

describe('imports in the editor', () => {
  test('never go in circles between files', () => {
    expect(editor.size).toBeGreaterThan(4);
    expect(findCircle(editor)).toBeNull();
  });

  test('never go in circles between folders', () => {
    const partOf = (file: string) =>
      file.startsWith('core/') ? 'core' : posix.dirname(file).split('/', 2).join('/');
    expect(foldersOf(editor, partOf).size).toBeGreaterThan(8);
    expect(findCircle(foldersOf(editor, partOf))).toBeNull();
  });

  test('of the shared parts in ui stay in ui, except for ranges', () => {
    const outside = [...editor]
      .filter(([file]) => file.startsWith('editor/ui/'))
      .flatMap(([, imported]) => imported.filter((file) => !file.startsWith('editor/ui/')));
    expect(outside.filter((file) => file !== 'core/model/parameterRange.ts')).toEqual([]);
  });

  test('of the state and the texts need no component', () => {
    const outside = [...editor]
      .filter(([file]) => /^editor\/(store|text)\//.test(file))
      .flatMap(([, imported]) => imported.filter((file) => !/^(core|editor\/(store|text))\//.test(file)));
    expect(outside).toEqual([]);
  });
});
