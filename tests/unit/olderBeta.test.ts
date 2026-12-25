// Files and copies in the browser that this app wrote before links were a part of the design.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { expectSameAfterSaving, openSaved } from '../support/savedFile.ts';

const textOf = (name: string) => readFileSync(new URL(`../files/${name}.slfm`, import.meta.url), 'utf8');
const VERSION_1 = textOf('version-1');
const OLDER = textOf('older-beta');

test('a file with every field opens as the same design as one of today', () => {
  const { groups, links } = expectSameAfterSaving(openSaved(OLDER));
  // Only a link held the hexagon, so it is a group of its own now.
  expect(groups.map(({ tiles }) => tiles.length)).toEqual([3, 2, 1]);
  expect(links).toHaveLength(1);
  expect(openSaved(VERSION_1).links).toHaveLength(1);
});

test('damage is found as in a file of today', () => {
  const changed = (change: (file: ReturnType<typeof JSON.parse>) => void) => {
    const file = JSON.parse(OLDER);
    change(file);
    const opened = openDesign(JSON.stringify(file), () => 'id');
    return opened.ok ? null : opened.error;
  };
  const beta = (path: string) => ({ kind: 'earlierBeta', flaw: { kind: 'malformed', path } });
  expect(changed((file) => delete file.settings)).toEqual(beta('settings'));
  expect(changed((file) => delete file.groups[1].planarJoins)).toEqual(beta('groups.1.joins'));
  expect(changed((file) => (file.groups[1].nonPlanarJoins[0].a = 5))).toEqual(
    beta('groups.1.nonPlanarJoins.0.a'),
  );
  expect(changed((file) => (file.groups[1].planarJoins[0].a.tile = 'gone'))).toMatchObject({
    flaw: { kind: 'inconsistent' },
  });
});
