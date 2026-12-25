/** Characters that Windows doesn't allow in a file name, among them those that macOS and Linux don't. */
const FORBIDDEN = /[<>:"/\\|?*\p{Cc}]/gu;
/** Names of devices on Windows, whatever ending they have. */
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i;
/** Linux allows 255 bytes with the ending. This leaves room for what browsers add, such as " (1)". */
const MAX_BYTES = 200;

/** The nearest name that a file can have on Windows, macOS and Linux. Empty if there is nothing to go by. */
export const fileNameFrom = (name: string): string =>
  shortened(name.replace(FORBIDDEN, '-').replace(/\s+/g, ' '))
    // Files that begin with a dot are hidden, and Windows drops dots and spaces at the end.
    .replace(/^[. ]+|[. ]+$/g, '')
    .replace(DEVICE, '$1-');

/** `name` and then `ending`, which is still there if the name is so long that it has to be cut. */
export const withEnding = (name: string, ending: string): string =>
  shortened(name, MAX_BYTES - size(ending)) + ending;

const size = (text: string): number => new TextEncoder().encode(text).length;

function shortened(name: string, bytes = MAX_BYTES): string {
  if (size(name) <= bytes) return name;
  let short = '';
  // Not in the middle of what people see as one character.
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    if (size(short + segment) > bytes) break;
    short += segment;
  }
  return short;
}
