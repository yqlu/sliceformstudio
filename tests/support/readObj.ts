/** What a program for 3D gets out of an OBJ. */
export interface ReadObject {
  readonly name: string;
  readonly material: string;
  readonly corners: readonly (readonly [x: number, y: number, z: number])[];
  /** By the numbers of the corners of all objects before it and its own, from 0. */
  readonly faces: readonly (readonly number[])[];
}
export function readObj(text: string): readonly ReadObject[] {
  const [, ...parts] = text.split(/^o /m);
  return parts.map((part) => ({
    name: /^\S+/.exec(part)?.[0] ?? '',
    material: /^usemtl (\S+)$/m.exec(part)?.[1] ?? '',
    corners: [...part.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map(([, x, y, z]) => [
      Number(x),
      Number(y),
      Number(z),
    ]),
    faces: [...part.matchAll(/^f (.+)$/gm)].map(([, corners = '']) =>
      corners.split(' ').map((corner) => Number(corner) - 1),
    ),
  }));
}
/** The colors in the file beside it, by their names. */
export const readMtl = (text: string): ReadonlyMap<string, readonly number[]> =>
  new Map(
    [...text.matchAll(/^newmtl (\S+)\nKd (\S+) (\S+) (\S+)$/gm)].map(([, name = '', ...color]) => [
      name,
      color.map(Number),
    ]),
  );
