import { describe, expect, test } from 'vitest';
import type { CommandError } from '../../../src/core/commands/command.ts';
import { openDesign } from '../../../src/core/file/openDesign.ts';
import { parseStripInput } from '../../../src/core/trace/stripInput.ts';
import { typedTileDef } from '../../../src/core/typed/newTileDef.ts';
import {
  CANNOT_KEEP,
  changedMessage,
  commandMessage,
  copiedTogetherMessage,
  copyMessage,
  cropMessage,
  DROP_MESSAGES,
  fileMessage,
  INFERRED_IN_USE,
  keptMessage,
  LINKED_GROUP,
  missingJoinsMessage,
  notKeptMessage,
  ONLY_STRIPS_CHANGED,
  openMessage,
  PART_MISSING,
  savedMessage,
} from '../../../src/editor/text/messages.ts';
import { typedStripMessage } from '../../../src/editor/text/typedStripMessage.ts';
import { typedTileMessage } from '../../../src/editor/text/typedTileMessage.ts';
import { idSource } from '../../support/compare.ts';
import { corpusText } from '../../support/recordings.ts';

/** Whole sentences, without words that only a programmer knows. */
function expectPlain(message: string): void {
  expect(message).toMatch(/^[“\p{Lu}].*\.$/u);
  expect(message).not.toMatch(/undefined|null|NaN|\[object|json|valid|polygon|pattern/i);
}

test.each<[CommandError['kind'], RegExp]>([
  ['notFound', /gone/],
  ['tileDefInUse', /on the canvas/],
  ['edgeLengthMismatch', /different lengths/],
  ['edgeAlreadyJoined', /already joined/],
  ['alreadyConnected', /same group/],
  ['notJoined', /nothing to break/],
  ['noCropArea', /three corners/],
  ['croppedAndLinked', /Break such edges first, or remove the crop/],
])('a command refused with %s is explained', (kind, words) => {
  expectPlain(commandMessage({ kind }));
  expect(commandMessage({ kind })).toMatch(words);
});

test.each([
  ['oneIsLeft', /Only one of them is left.*Undo brings the other one back/],
  ['noneIsLeft', /now there is none.*Undo brings it back/],
  ['hidesTiles', /strips show only inside its crop/],
] as const)('what a join did to crops is explained: %s', (change, words) => {
  expectPlain(cropMessage(change));
  expect(cropMessage(change)).toMatch(words);
  // Two equally large groups can be joined too.
  expect(cropMessage(change)).not.toMatch(/smaller|larger/);
});

test('a copy says what was copied with it', () => {
  for (const others of [1, 3]) expectPlain(copiedTogetherMessage(others));
  expect(copiedTogetherMessage(1)).toMatch(/with the group that is/);
  expect(copiedTogetherMessage(3)).toMatch(/with the 3 groups that are/);
});

test('what can’t be done says what is in the way', () => {
  expectPlain(LINKED_GROUP);
  expectPlain(INFERRED_IN_USE);
});

test('an offer counts the pairs', () => {
  expectPlain(missingJoinsMessage(1));
  expect(missingJoinsMessage(1)).toMatch(/^Two edges lie/);
  expect(missingJoinsMessage(14)).toMatch(/^14 pairs of edges lie .*\.$/);
});

describe('a file that can’t be opened', () => {
  const messageFor = (text: string) => {
    const opened = openDesign(text, idSource());
    if (opened.ok) throw new Error('This file opens');
    return openMessage(opened.error, 'star');
  };
  test.each([
    ['<!doctype html>', /isn’t a Sliceform Studio design/],
    ['{"some": "file"}', /isn’t a Sliceform Studio design/],
    ['{"version": "0.3"}', /isn’t a Sliceform Studio design/],
    ['{"version": 0.1}', /version 0\.1 .* too old/],
    ['{"version": 7}', /newer version/],
    ['{"version": "1.1"}', /newer version/],
    ['{"version": 1}', /still being tested.* can’t be opened any more/],
    ['{"version": "1.0-beta"}', /still being tested.* or the file is damaged/],
    ['{"version": 0.3}', /damaged/],
  ])('%s', (text, words) => {
    expectPlain(messageFor(text));
    expect(messageFor(text)).toMatch(words);
    expect(messageFor(text)).toContain('“star”');
  });
  test('one with the right ending is damaged, whatever is left of it', () => {
    for (const text of ['', '{"version": "1.0-beta", "palette": [']) {
      const opened = openDesign(text, idSource());
      if (opened.ok) throw new Error('This file opens');
      expectPlain(openMessage(opened.error, 'star.slfm'));
      expect(openMessage(opened.error, 'star.slfm')).toMatch(/“star\.slfm” is damaged.*get it again/);
    }
  });
  test('one that lost the shapes of its tiles', () => {
    expect(messageFor(corpusText('broken/missing_tile_definitions'))).toMatch(
      /shape of one of its tiles is missing/,
    );
  });
});

test('what can happen to files is said in whole sentences', () => {
  for (const kind of ['tooLarge', 'unreadable', 'removed'] as const) expectPlain(fileMessage(kind, 'star'));
  for (const outcome of ['saved', 'withoutDraft', 'broken', 'notLoaded'] as const)
    expectPlain(savedMessage(outcome, 'star'));
  for (const message of [copyMessage, keptMessage, notKeptMessage]) expectPlain(message('star'));
  for (const name of ['star', 'moon']) expectPlain(changedMessage('star', { name, changedAt: 0 }));
  for (const text of [...Object.values(DROP_MESSAGES), CANNOT_KEEP, ONLY_STRIPS_CHANGED, PART_MISSING])
    expectPlain(text);
});

describe('a tile that can’t be made', () => {
  const messageFor = (lengths: string, angles: string) => {
    const typed = { lengths, angles };
    const made = typedTileDef(typed, idSource());
    if (made.ok) throw new Error('This tile can be made');
    return typedTileMessage(made.error, typed);
  };
  test.each([
    ['', '', /Enter side lengths, angles or both/],
    ['1, 1, 1; 1', '', /“;” can’t be here/],
    ['1, 1, 1 +', '', /side lengths stop too early/],
    ['1, 1, pi', '', /“pi” has no meaning here/],
    ['1, 1, 1/0', '', /divides by zero/],
    ['1, 1, sqrt(-2)', '', /no square root/],
    ['1, 1, 9e999', '', /too large/],
    ['1, 1', '', /at least 3 sides/],
    ['1, 0, 1', '', /Side 2 has no length/],
    ['1, 1, 9999999', '', /Side 3 is too long/],
    ['', '90, 90, 400', /Angle 3 is impossible/],
    ['1, 1, 1', '90, 90, 90, 90', /3 side lengths and 4 angles/],
    ['', '90, 90, 90', /add up to 270°.* have to add up to 180°/],
    ['1, 2, 1, 1', '90, 90, 90, 90', /misses the start of the first one by 1\./],
  ])('%s and %s', (lengths, angles, words) => {
    expectPlain(messageFor(lengths, angles));
    expect(messageFor(lengths, angles)).toMatch(words);
  });
  test('too many brackets', () => {
    expect(messageFor('('.repeat(200), '')).toMatch(/too many brackets/);
  });
});

test.each([
  ['', /at least one strip/],
  ['10, 20', /“10” can’t be at the start/],
  ['[[[10, 20]], [[30]]', /ends too early/],
  ['[[[10, 20]]]]', /bracket too many/],
  ['[[[10]]] ; [[[20]]]', /“;” comes after the end/],
  ['[[[10, 20]], [[30; 40]]]', /^Strip 2, part 1: “;” doesn’t belong here/],
  ['[[[10], [20 30]]]', /^Strip 1, part 2: a comma is missing/],
  ['[[[10]], ]', /^Strip 2: .* nothing after it/],
  ['[[[10]], []]', /^Strip 2 has no lengths/],
  ['[10, 20]', /^Strip 1 needs brackets of its own/],
  ['[[10, 20]]', /^Strip 1: each part needs brackets/],
  ['[[[10]], [[20, -4]]]', /^Strip 2, part 1: a length can’t be negative/],
  ['[[[10, 1e999]]]', /^Strip 1, part 1: a length is too large/],
])('what is wrong with the typed strips “%s” is said with its place', (text, words) => {
  const read = parseStripInput(text);
  if (read.ok) throw new Error('These strips can be read');
  expectPlain(typedStripMessage(read.error));
  expect(typedStripMessage(read.error)).toMatch(words);
});
