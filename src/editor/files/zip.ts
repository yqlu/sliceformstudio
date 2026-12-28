/** Several files in one, because a browser asks before it saves two at a time. */
export async function zipOf(
  files: readonly { readonly name: string; readonly text: string }[],
): Promise<Blob> {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const listed: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const { name, text } of files) {
    const [title, plain] = [encoder.encode(name), encoder.encode(text)];
    const packed = await deflated(plain);
    const shared = [
      ...[2, 20],
      // Names are in UTF-8.
      ...[2, 0x0800],
      ...[2, 8],
      // The first day that the format knows. A time would make each file another one.
      ...[2, 0, 2, 0x21],
      ...[4, checksum(plain), 4, packed.length, 4, plain.length, 2, title.length, 2, 0],
    ];
    const local = numbers([4, 0x04034b50, ...shared]);
    listed.push(numbers([4, 0x02014b50, 2, 20, ...shared, 2, 0, 2, 0, 2, 0, 4, 0, 4, at]), title);
    parts.push(local, title, packed);
    at += local.length + title.length + packed.length;
  }
  const size = listed.reduce((sum, { length }) => sum + length, 0);
  const end = numbers([4, 0x06054b50, 2, 0, 2, 0, 2, files.length, 2, files.length, 4, size, 4, at, 2, 0]);
  return new Blob([...parts, ...listed, end], { type: 'application/zip' });
}

/** Pairs of how many bytes a number has, and the number. The lowest byte is the first. */
function numbers(pairs: readonly number[]): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  for (let i = 0; i < pairs.length; i += 2) {
    for (let k = 0; k < (pairs[i] ?? 0); k++) bytes.push(((pairs[i + 1] ?? 0) >>> (8 * k)) & 255);
  }
  return Uint8Array.from(bytes);
}

async function deflated(plain: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const packed = new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(packed).arrayBuffer());
}

/** CRC-32 */
function checksum(bytes: Uint8Array): number {
  let sum = 0xffffffff;
  for (const byte of bytes) {
    sum ^= byte;
    for (let k = 0; k < 8; k++) sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0);
  }
  return (sum ^ 0xffffffff) >>> 0;
}
