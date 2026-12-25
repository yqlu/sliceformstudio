declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

/** A shape plus its motif, shared by every placed copy. */
export type TileDefId = Brand<string, 'TileDefId'>;
/** One placed copy of a tile definition. */
export type TileId = Brand<string, 'TileId'>;
export type GroupId = Brand<string, 'GroupId'>;
export type ColorGroupId = Brand<string, 'ColorGroupId'>;
export type EdgeIndex = Brand<number, 'EdgeIndex'>;
/** Position in the tile's generated, uncropped list of strands. */
export type StrandIndex = Brand<number, 'StrandIndex'>;
/** Position in the list of strands left after cropping. */
export type CutStrandIndex = Brand<number, 'CutStrandIndex'>;
export type StripIndex = Brand<number, 'StripIndex'>;
export type Degrees = Brand<number, 'Degrees'>;
export type Radians = Brand<number, 'Radians'>;
export type HexColor = Brand<`#${string}`, 'HexColor'>;

// The only places that turn plain values into branded ones.
export const tileDefId = (id: string) => id as TileDefId;
export const tileId = (id: string) => id as TileId;
export const groupId = (id: string) => id as GroupId;
export const colorGroupId = (id: string) => id as ColorGroupId;
export const strandIndex = (index: number) => index as StrandIndex;
export const cutStrandIndex = (index: number) => index as CutStrandIndex;
export const stripIndex = (index: number) => index as StripIndex;
export const degrees = (value: number) => value as Degrees;
export const radians = (value: number) => value as Radians;

/** Edge numbers wrap around, so -1 is the last edge and `sides` is the first. */
export const edgeIndex = (index: number, sides: number) => (((index % sides) + sides) % sides) as EdgeIndex;

/** Accepts #rgb and #rrggbb. The result is upper case, so equal colors are equal strings. */
export function hexColor(text: string): HexColor | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())?.[1];
  if (digits === undefined) return null;
  const full = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits;
  return `#${full.toUpperCase()}` as HexColor;
}

export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T) => ({ ok: true, value }) as const;
export const err = <E>(error: E) => ({ ok: false, error }) as const;

export const assertNever = (x: never): never => {
  throw new Error(`Unhandled case: ${JSON.stringify(x)}`);
};

/** For values that an invariant guarantees. Failing here is a bug in this code, not a user mistake. */
export function defined<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Missing ${what}`);
  return value;
}
