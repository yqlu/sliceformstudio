import { expect, test } from 'vitest';
import { zipOf } from '../../../src/editor/files/zip.ts';
import { readZip } from '../../support/readZip.ts';

test('has all files as they were, with any name and of any length', async () => {
  const files = [
    { name: 'Ünal 星.obj', text: 'v 1 2 3\n'.repeat(20_000) },
    { name: 'Ünal 星.mtl', text: 'newmtl Grün\n' },
    { name: 'empty', text: '' },
  ];
  const zip = await zipOf(files);
  expect(zip.type).toBe('application/zip');
  expect(readZip(Buffer.from(await zip.arrayBuffer()))).toEqual(files);
  expect(zip.size).toBeLessThan(5000);
});

test('is the same file each time', async () => {
  const make = async () => Buffer.from(await (await zipOf([{ name: 'a', text: 'b' }])).arrayBuffer());
  expect(await make()).toEqual(await make());
});
