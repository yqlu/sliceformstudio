import { crc32, inflateRawSync } from 'node:zlib';

/** The files in a ZIP, in its order, read by its table of contents as programs do it. Fails if something in it is wrong. */
export function readZip(bytes: Buffer): readonly { readonly name: string; readonly text: string }[] {
  const end = bytes.length - 22;
  if (bytes.readUInt32LE(end) !== 0x06054b50) throw new Error('It has no end');
  const [count, size, start] = [
    bytes.readUInt16LE(end + 10),
    bytes.readUInt32LE(end + 12),
    bytes.readUInt32LE(end + 16),
  ];
  if (start + size !== end) throw new Error('The table of contents is somewhere else');
  let at = start;
  return Array.from({ length: count }, () => {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error('No entry');
    const [flags, method] = [bytes.readUInt16LE(at + 8), bytes.readUInt16LE(at + 10)];
    if (!(flags & 0x0800) || method !== 8) throw new Error('Not in UTF-8, or not deflated');
    const [sum, packed, plain] = [16, 20, 24].map((offset) => bytes.readUInt32LE(at + offset));
    const length = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString('utf8', at + 46, at + 46 + length);
    if (bytes.readUInt32LE(local) !== 0x04034b50) throw new Error(`${name} isn’t where it should be`);
    // What stands before the file has to say the same as the table of contents.
    if (!bytes.subarray(local + 4, local + 30).equals(bytes.subarray(at + 6, at + 32)))
      throw new Error('Not the same');
    const from = local + 30 + bytes.readUInt16LE(local + 26);
    const text = inflateRawSync(bytes.subarray(from, from + (packed ?? 0)));
    if (text.length !== plain || crc32(text) !== sum) throw new Error(`${name} is broken`);
    at += 46 + length;
    return { name, text: text.toString('utf8') };
  });
}
