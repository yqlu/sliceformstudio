import type { Brand } from '../brand.ts';

/** 180° · num / den, in lowest terms. */
export interface PiFraction {
  readonly num: number;
  readonly den: number;
}
/** integer + Σ coeff · 2cos(angle), in unit edges. φ is 2cos 36°, √2 is 2cos 45°. */
export interface ExactLength {
  readonly integer: number;
  readonly cosines: readonly { readonly coeff: number; readonly angle: PiFraction }[];
}
/** Q: every direction in the group is a multiple of 180°/Q. */
export type RingOrder = Brand<number, 'RingOrder'>;
/** 0 … 2Q-1 */
export type RotationStep = Brand<number, 'RotationStep'>;
/** Fully reduced coefficients of 1, ζ, ζ², … with ζ = e^{iπ/Q}. Equal points have equal arrays. */
export type RingVector = Brand<readonly number[], 'RingVector'>;
