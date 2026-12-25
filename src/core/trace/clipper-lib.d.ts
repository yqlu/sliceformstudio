/** The parts of clipper-lib 1.0.0 (Clipper 6.1.3) that clipper.ts uses. */
declare module 'clipper-lib' {
  /** Whole numbers. */
  export interface IntPoint {
    X: number;
    Y: number;
  }
  export type Path = IntPoint[];
  export type Paths = Path[];
  export type EnumValue<Name extends string> = number & { readonly __enum?: Name };

  class Clipper {
    AddPaths(paths: Paths, type: EnumValue<'PolyType'>, closed: boolean): boolean;
    /** Replaces the contents of `solution`. */
    Execute(
      operation: EnumValue<'ClipType'>,
      solution: Paths,
      subjectFill: EnumValue<'PolyFillType'>,
      clipFill: EnumValue<'PolyFillType'>,
    ): boolean;
  }
  class ClipperOffset {
    constructor(miterLimit?: number, arcTolerance?: number);
    AddPaths(paths: Paths, join: EnumValue<'JoinType'>, end: EnumValue<'EndType'>): void;
    /** Replaces the contents of `solution`. */
    Execute(solution: Paths, delta: number): void;
  }

  const ClipperLib: {
    readonly Clipper: typeof Clipper;
    readonly ClipperOffset: typeof ClipperOffset;
    readonly ClipType: Readonly<Record<'ctUnion' | 'ctDifference' | 'ctIntersection', EnumValue<'ClipType'>>>;
    readonly PolyType: Readonly<Record<'ptSubject' | 'ptClip', EnumValue<'PolyType'>>>;
    readonly PolyFillType: Readonly<Record<'pftNonZero' | 'pftPositive', EnumValue<'PolyFillType'>>>;
    readonly JoinType: Readonly<Record<'jtMiter', EnumValue<'JoinType'>>>;
    readonly EndType: Readonly<Record<'etOpenButt', EnumValue<'EndType'>>>;
  };
  export default ClipperLib;
}
