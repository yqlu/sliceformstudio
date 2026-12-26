// Files and copies in the browser from before links, crops and inferred tiles got their present shape. Version 1.0-beta wrote all
// of the texts in tests/files/older-beta.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { strandsOn } from '../support/drawn.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { expectSameAfterSaving, openSaved } from '../support/savedFile.ts';
import { stripsByPlace } from '../support/surfaces.ts';

const textOf = (name: string) =>
  readFileSync(new URL(`../files/older-beta/${name}.slfm`, import.meta.url), 'utf8');
/** What the app of today makes of a file of the legacy app. */
const imported = (text: string): Design => openSaved(text);

describe('opens with the same strips and paint as the file that it was made from', () => {
  test.each([
    { name: 'gallery/rampart_colored', about: 'links and paint', strips: 97 },
    { name: 'gallery/festival_colored', about: 'a crop and paint', strips: 50 },
    { name: 'old/5star_infer_v02', about: 'strands that inferring gives', strips: 50 },
    { name: 'old/irregular_v02', about: 'links over gaps of less than 5 px', strips: 0 },
  ])('$name: $about', ({ name, strips }) => {
    const design = expectSameAfterSaving(openSaved(textOf(defined(name.split('/')[1], 'name'))));
    const wanted = imported(corpusText(name));
    expect(stripsByPlace(design)).toHaveLength(strips);
    expect(stripsByPlace(design)).toEqual(stripsByPlace(wanted));
    expect(design.groups.map(({ kind, tiles }) => [kind, tiles.length])).toEqual(
      wanted.groups.map(({ kind, tiles }) => [kind, tiles.length]),
    );
    expect(design.links).toHaveLength(wanted.links.length);
    const joins = (of: Design) => of.groups.map(({ id }) => indexDesign(of).joins(id).length);
    expect(joins(design)).toEqual(joins(wanted));
    expect(design.settings).toEqual(wanted.settings);
  });

  test('strands of single tiles, one of which inferring doesn’t give', () => {
    const { input } = recordedScenario<{ readonly withSections: { readonly input: string } }>(
      'version-02',
    ).withSections;
    // Two strips through the odd octagon are red, and one through a square is blue.
    const colorMap = [
      { color: { hex: '#ff0000' }, strips: [{ patternList: [[0, 7, 0]] }, { patternList: [[0, 7, 5]] }] },
      { color: { hex: '#0000ff' }, strips: [{ patternList: [[0, 1, 1]] }] },
    ];
    const wanted = imported(JSON.stringify({ ...JSON.parse(input), colorMap }));
    const design = expectSameAfterSaving(openSaved(textOf('single_tiles')));
    expect(stripsByPlace(design)).toEqual(stripsByPlace(wanted));
    expect(design.colors.map(({ color, strips }) => [color, strips.length])).toEqual([
      ['#FF0000', 2],
      ['#0000FF', 1],
    ]);
    // The octagon is a kind of tile of its own, behind the one that it was a copy of.
    expect(design.palette.map(({ motif }) => motif.kind)).toEqual(['infer', 'star', 'custom']);
    const [group] = design.groups;
    const own = group?.tiles.filter(({ def }) => def === design.palette[2]?.id) ?? [];
    expect(own.map(({ id }) => group?.tiles.findIndex((tile) => tile.id === id))).toEqual([7]);
    expect(strandsOn(design, defined(own[0], 'octagon').id).strands).toHaveLength(8);
  });
});

test('a file with every field opens as the same design as one of today', () => {
  const { groups, links, palette } = expectSameAfterSaving(openSaved(textOf('every_field')));
  // Only a link held the hexagon, so it is a group of its own now.
  expect(groups.map(({ tiles }) => tiles.length)).toEqual([3, 2, 1]);
  expect(links).toHaveLength(1);
  // The crop went over the whole canvas, and now each group has its part of it.
  expect(groups.map(({ crop }) => crop?.isOn)).toEqual([true, true, true]);
  // Two tiles had strands that their motifs don't draw.
  expect(palette.filter(({ motif }) => motif.kind === 'custom')).toHaveLength(3);
});

test('a cropped group that a damaged matrix mirrors can still be saved and opened again', () => {
  const file = JSON.parse(textOf('festival_colored'));
  for (const { toCanvas } of file.groups) {
    toCanvas.a *= -1;
    toCanvas.c *= -1;
  }
  const design = expectSameAfterSaving(openSaved(JSON.stringify(file)));
  expect(design.groups.map(({ crop }) => crop?.corners.length)).toEqual([4]);
  expect(stripsByPlace(design)).toHaveLength(50);
});

test('damage is found as in a file of today', () => {
  const changed = (change: (file: ReturnType<typeof JSON.parse>) => void) => {
    const file = JSON.parse(textOf('every_field'));
    change(file);
    const opened = openDesign(JSON.stringify(file), () => 'id');
    return opened.ok ? null : opened.error;
  };
  const beta = (path: string) => ({ kind: 'earlierBeta', flaw: { kind: 'malformed', path } });
  const inconsistent = { flaw: { kind: 'inconsistent' } };
  expect(changed((file) => delete file.settings)).toEqual(beta('settings'));
  expect(changed((file) => delete file.groups[1].planarJoins)).toEqual(beta('groups.1.joins'));
  expect(changed((file) => (file.groups[1].nonPlanarJoins[0].a = 5))).toEqual(
    beta('groups.1.nonPlanarJoins.0.a'),
  );
  expect(changed((file) => (file.groups[1].planarJoins[0].a.tile = 'gone'))).toMatchObject(inconsistent);
  expect(changed((file) => delete file.groups[1].tiles[2].ownStrands[0].path)).toEqual(
    beta('groups.1.tiles.2.ownStrands.0.path'),
  );
  expect(changed((file) => (file.groups[1].tiles[2].ownStrands[0].start.edge = 4))).toMatchObject(
    inconsistent,
  );
  expect(changed((file) => (file.crop.points[0].tile = 'gone'))).toMatchObject(inconsistent);
});
