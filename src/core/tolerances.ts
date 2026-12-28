/**
 * The tolerances of the core, so that nobody has to search for them. How doubtful a guess about a rounded size may be is in
 * recognize/guess.ts and sides.ts, and a few functions have a small one of their own.
 *
 * What is only for rounding goes into SAME, PRESET or BORDER, because a test tries those with three times as much and with a
 * third, and nothing may change. To find a value, measure in all designs how far apart things are that are meant to be in one
 * place, and things that aren't. If there is nothing between the two, it is a rule, and needs a name and a reason.
 *
 * Exact groups join, close and match tiles in whole numbers and need none of these. They are for what stays in
 * floating point, which is strands, strips and crops, and for groups of old files with rounded positions.
 *
 * None of them depends on how large a design is, except `RECOGNIZE.movePerPx`, which is only for old files. Strands are worked
 * out within their tile, so errors don't add up over the tiles.
 */

/** One edge unit, in px. */
const EDGE = 50;

/**
 * Closer than this, two things are the same and only rounding is between them.
 *
 * In all designs here, what is meant to be in one place is at most 0.0024 px apart in rounded files and 0.0005 px in exact
 * ones, and what isn't is at least 0.053 px apart. So nothing changes if this is three times as much or a third.
 */
export const SAME = {
  /** px */
  place: 0.01,
  /** px, for where strands end along an edge or a crop line. What isn't in one place there is at least 0.09 px apart. */
  end: 0.05,
  /** The same as a fraction of an edge of 1. */
  proportion: 0.05 / EDGE,
  /** Sine of the angle between two rays of a custom motif. Its control points are rounded, and rays can be 1 px long. */
  sine: 1e-4,
} as const;

/**
 * The same for the rays of the presets. They are worked out from the corners of a tile, with noise of about 0.00000002. The
 * sliders can stop anywhere, also where rays are nearly parallel or nearly meet at the edge, so these are smaller.
 */
export const PRESET = {
  /** px */
  place: 1e-4,
  sine: 1e-6,
} as const;

/**
 * For the borders of strips that meet while they get wider. Where they do that depends on the width, so there is no distance
 * that they always keep, and these are as small as rounding allows.
 */
export const BORDER = {
  /** Anything with less is 0, but for the last digits of a calculation. */
  nothing: 1e-9,
  /** Sine of the angle between two directions. With less, they are parallel. */
  parallel: 1e-6,
  /** px. Two widths that differ by less are the same. */
  width: 1e-6,
  /** px. Two that are this close have met. Places in rounded files are up to 0.0024 px off. */
  met: 0.005,
  /** Radians. In rounded files, borders that are meant to be parallel are up to this far from it. */
  nearlyParallel: 0.01,
  /** Radians. With less between them, two borders that face each other meet everywhere at once. */
  facing: 1e-3,
  /** px². What is smaller can't be seen, but its outline can. */
  visible: 0.01,
} as const;

/** px. Positions are kept with 6 decimals, so what is on a line can be nearly this far from it. */
export const ROUNDING = 1e-5;

/**
 * px, 0.28 mm on paper. Closer than this, two places are one for somebody who looks at them or cuts them. Joined edges in
 * rounded groups can be this far apart, and with them all that meets there. Strips have no shorter pieces.
 */
export const APART = 1;

/**
 * px. How far tiles can reach over the edge between them and still be drawn side by side. In one tiling with rounded sizes it
 * is 1.4 px, and in all others less than 0.9.
 */
export const SIDE_BY_SIDE = 1.5 * APART;

/**
 * Sine. In an exact group, tiles that aren't turned in the same way differ by at least 180°/210, and with rounding, those that
 * are by less than a millionth.
 */
export const SAME_TURN = 1e-4;

/** How the parts of cut strands that are painted compare. Both are fractions. */
export const PAINTED = {
  /** Of a strand. Parts have 6 decimals, so two that touch can seem to be this far apart. */
  touching: 1e-5,
  /**
   * Of the shorter part. An edit can move the place where a crop cuts a strand a little, and then a piece covers the end of what
   * was its neighbor. It doesn't get the color of that if it is less than this.
   */
  sliver: 0.1,
} as const;

/**
 * mm on the sheet. With less paper than this between two slits from opposite sides, a strip falls apart. In all designs here,
 * there are at least 2.2 mm.
 */
export const LEAST_PAPER = 0.5;

/**
 * px, 1.4 mm on the sheet. If a crop line leaves less paper than this behind the last slit of a strip, that may tear, so the
 * strip is extended as at a crossing. In all cropped designs here, there are at least 6 px.
 */
export const LEAST_BEHIND_SLIT = 4;

/**
 * Fraction of a segment. Strands that meet this close to an end of one only touch there, and the paper gets no slit. The
 * search of the optimizer and motifs that are being dragged have meetings at any distance, so this is a limit and no gap.
 */
export const TOUCHING = 0.01;

/** px. As paper, a strip has one bend or slit where the places of two parts are nearer to each other than this. Real ones never are. */
export const SAME_NODE = 0.05;

/** px. Bends and slits of paper share their corners if they are nearer to each other than this, or a face between them would have no area. */
export const SAME_CORNER = 0.01;

/**
 * px², twice the area between two rays. Rays with less between them are one line, so a strand gets no corner there. While a
 * control point is dragged, anything can be between them. The legacy app used the same, and saved designs have to keep their looks.
 */
export const IN_LINE = 1;

/** Radians, about 0.6 degrees. A strip that turns less at an edge gets no crease there. */
export const LEAST_CREASE = 0.01;

/**
 * Radians. Within a tile, a corner that turns less is left out. A hair over 4 degrees, because `starter/18filler` has creases
 * of exactly 4 degrees that have to go.
 */
export const NEARLY_STRAIGHT = (4.0001 * Math.PI) / 180;

/** px, a hundredth of an edge. Halves of a tile that differ by less look alike, which only decides how it lies in the palette. */
export const LOOKS_SYMMETRIC = 0.5;

/** Edge units, 2.5 px. How far the outline of a typed tile may miss its start. */
export const TYPED_GAP = 0.05;

/** px, 0.07 mm on paper. A rectangle that someone typed with 1.41 for √2 needs 0.11. */
const MOVE = 0.25;

/**
 * px. In groups of old files, joined edges that are nearer to each other than this were meant to touch. One tiling with rounded
 * sizes has gaps of 1.2 to 1.6 px. Edges that somebody linked where they were are over 1,100 px apart in all designs here.
 */
export const MEANT_TO_TOUCH = 5;

/** px. Two strands that are at most this far apart, for longer than the other number, run in the same place. */
export const ON_EACH_OTHER = { apart: 0.1, along: APART } as const;

/**
 * A relation between lines that is less off than this is met. 0.05 px are 0.014 mm on paper, a strip only gets a crease from 0.6
 * degrees on, and a ratio of lengths that is off by this changes an edge by 0.05 px.
 */
export const MET = { px: 0.05, degrees: 0.05, ratio: 0.05 / EDGE } as const;

/** What relations have to come closer in all, by weight, to be worth moving more lines or going another way. In px and degrees. */
export const WORTHWHILE = 0.05;

/** How far things may move when a file with rounded positions gets exact ones. */
export const RECOGNIZE = {
  /** px, for corners of tiles. */
  move: MOVE,
  /**
   * How much farther a corner may move for every px that it is away from the middle of its group. The only tolerance that
   * grows with a design, because corrections of shapes add up: 1.62 for φ makes such sides 0.12% too long, and tiles that
   * were joined one by one are off by about as much again. Nothing but the size of the whole changes a little, because each
   * tile keeps its shape within `move` and the joins stay the same.
   */
  movePerPx: 0.0025,
  /** Edge units. A side can change by this much if both of its ends move. That is for the side that takes up what all others are off. */
  lastSide: (2 * MOVE) / EDGE,
  /** Edge units, for all other sides. With more, too many shapes with sizes of their own are taken for simple ones. */
  side: 0.004,
  /** Radians, 0.6 degrees. A side of 1 turns by nearly as much if its ends move in opposite directions. */
  angle: (0.6 * Math.PI) / 180,
  /** px, for corners of strands, which can move more than those of their tile. */
  strand: 2 * MOVE,
} as const;
