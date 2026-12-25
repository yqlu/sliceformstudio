import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, test } from 'vitest';

const CORE = 'src/core';
const files = readdirSync(CORE, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts'));
/** The files that each file of the core imports from the core, types included. */
const imports = new Map(
  files.map((file) => {
    const found = readFileSync(`${CORE}/${file}`, 'utf8').matchAll(/ from '(\.[^']+)'/g);
    return [file, [...found].map(([, path = '']) => posix.join(posix.dirname(file), path))];
  }),
);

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

describe('imports in the core never go in circles', () => {
  test('between files', () => {
    expect([...imports.values()].flat().length).toBeGreaterThan(200);
    expect(findCircle(imports)).toBeNull();
  });

  test('between folders', () => {
    const folders = new Map<string, Set<string>>();
    for (const [file, imported] of imports) {
      const folder = posix.dirname(file);
      const others = folders.get(folder) ?? new Set();
      for (const other of imported.map(posix.dirname)) if (other !== folder) others.add(other);
      folders.set(folder, others);
    }
    expect(folders.size).toBeGreaterThan(8);
    expect(findCircle(folders)).toBeNull();
  });
});
