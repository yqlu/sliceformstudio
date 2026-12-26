import type { CanvasTool } from '../tool.ts';

/** Picks lines. */
export const adjustTool = (): CanvasTool => ({ hover: () => 'pan', press: () => ({}) });
