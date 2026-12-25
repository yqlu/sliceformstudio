/** In px on the canvas. */
interface LineWidths {
  readonly edge: number;
  readonly strand: number;
  /** The dots at the corners of tiles, by which groups are turned. */
  readonly handle: number;
}

/**
 * Lines get thinner when zooming out, but less than the drawing does, so that strands can still be told apart.
 */
export function lineWidths(zoom: number): LineWidths {
  const edge = Math.max(0.7, 1.75 * zoom ** 0.6);
  const strand = edge * 0.75;
  const handle = Math.min(8, edge * 4);
  return { edge: edge / zoom, strand: strand / zoom, handle: handle / zoom };
}
