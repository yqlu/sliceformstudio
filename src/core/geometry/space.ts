/**
 * tile, group, canvas: px, one edge unit = 50, y down.
 * edge: origin at a strand's start point, x along the start edge, y into the tile, unit = that edge's length.
 * sheet: px on the cutting template.
 */
export type Space = 'edge' | 'tile' | 'group' | 'canvas' | 'screen' | 'sheet';
declare const space: unique symbol;
declare const from: unique symbol;
declare const to: unique symbol;

export interface Point<S extends Space> {
  readonly x: number;
  readonly y: number;
  readonly [space]?: S;
}

/** x' = a·x + c·y + e,  y' = b·x + d·y + f  (same order as an SVG matrix()) */
export interface Affine<From extends Space, To extends Space> {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
  readonly [from]?: From;
  readonly [to]?: To;
}

export const point = <S extends Space>(x: number, y: number): Point<S> => ({ x, y });

export function apply<A extends Space, B extends Space>(m: Affine<A, B>, p: Point<NoInfer<A>>): Point<B> {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

/** Runs `inner` first, then `outer`. */
export function compose<A extends Space, B extends Space, C extends Space>(
  outer: Affine<B, C>,
  inner: Affine<A, NoInfer<B>>,
): Affine<A, C> {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

/** Whether a matrix turns and moves things but doesn't change their size. Files have some that are 0.00003 off. */
export const isRigid = ({ a, b, c, d }: Affine<Space, Space>): boolean =>
  [a - d, b + c, a * a + b * b - 1].every((off) => Math.abs(off) < 0.001);

/** The matrix must be invertible. Every matrix in the app is a rotation, a translation or a zoom. */
export function invert<A extends Space, B extends Space>(m: Affine<A, B>): Affine<B, A> {
  const det = m.a * m.d - m.b * m.c;
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}

export const identity = <A extends Space, B extends Space>(): Affine<A, B> => ({
  a: 1,
  b: 0,
  c: 0,
  d: 1,
  e: 0,
  f: 0,
});

export const translation = <A extends Space, B extends Space = A>(x: number, y: number): Affine<A, B> => ({
  a: 1,
  b: 0,
  c: 0,
  d: 1,
  e: x,
  f: y,
});

/** Turns the x axis towards the y axis, which looks clockwise because y points down. */
export const rotation = <A extends Space, B extends Space = A>(angle: number): Affine<A, B> => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
};

export const scaling = <A extends Space, B extends Space = A>(factor: number): Affine<A, B> => ({
  a: factor,
  b: 0,
  c: 0,
  d: factor,
  e: 0,
  f: 0,
});
