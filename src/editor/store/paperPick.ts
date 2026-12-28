import type { HexColor } from '../../core/brand.ts';
import type { Design } from '../../core/model/design.ts';
import type { StripRef } from '../../core/trace/recolor.ts';

/** What is lifted out of the paper in 3D: all strips of a color, or a single one. */
export type PaperPick =
  | { readonly kind: 'color'; readonly color: HexColor | null }
  | {
      readonly kind: 'strip';
      readonly strip: StripRef;
      /** The design that it was picked in. With other tiles, the same number can be another strip. */
      readonly of: Design;
    };
