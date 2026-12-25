import type { CanvasTool } from '../tool.ts';

/** Every drag pans. */
export const stripsTool = (): CanvasTool => ({
  hover: () => 'pan',
  press: () => ({}),
});
