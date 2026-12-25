const WIDTH = 100;

/**
 * JSON that a person can read and that git can compare. What fits on a line is on one line, and so is everything that
 * has no list of objects in it, such as a tile with its position. Lists of objects that are too long have a line for each,
 * and so do lists of lists of pairs, such as painted strips.
 */
export function layOut(value: unknown, indent = ''): string {
  const oneLine = JSON.stringify(value);
  if (indent.length + oneLine.length <= WIDTH || !hasListOfObjects(value)) return oneLine;
  const deeper = `${indent}  `;
  const lines = Array.isArray(value)
    ? value.map((item) => layOut(item, deeper))
    : Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${layOut(item, deeper)}`);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return `${open}\n${lines.map((line) => deeper + line).join(',\n')}\n${indent}${close}`;
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** A list of plain values, such as a pair, takes no more room than a word. */
const isLarge = (value: unknown): boolean =>
  isObject(value) && (!Array.isArray(value) || value.some(isObject));

const hasListOfObjects = (value: unknown): value is object =>
  isObject(value) &&
  ((Array.isArray(value) && value.some(isLarge)) || Object.values(value).some(hasListOfObjects));
