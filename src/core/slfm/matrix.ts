import type { Affine, Space } from '../geometry/space.ts';
import type { LegacyMatrix } from './schema.ts';

export const toAffine = <A extends Space, B extends Space>([x, y]: LegacyMatrix): Affine<A, B> => ({
  a: x[0],
  b: y[0],
  c: x[1],
  d: y[1],
  e: x[2],
  f: y[2],
});
