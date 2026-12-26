import type { CanvasTool } from '../tool.ts';

/** Picks the corners of a crop. */
export const cropTool = (): CanvasTool => ({ hover: () => 'pan', press: () => ({}) });
