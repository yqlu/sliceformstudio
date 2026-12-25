/** In px on the canvas. */
interface LineWidths {
  readonly strand: number;
  readonly edge: number;
  /** The dots at the corners of tiles, by which groups are turned. */
  readonly handle: number;
}

/**
 * Lines get thinner when zooming out, but less than the drawing does, so that strands can still be told apart.
 */
export function lineWidths(zoom: number): LineWidths {
  const strand = Math.max(0.7, 1.75 * zoom ** 0.6);
  const edge = strand * 0.75;
  const handle = Math.min(8, edge * 5);
  return { strand: strand / zoom, edge: edge / zoom, handle: handle / zoom };
}
