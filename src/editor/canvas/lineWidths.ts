/**
 * Lines get thinner when zooming out, but less than the drawing does, so that strands can still be told apart. The widths
 * are in px on the canvas.
 */
export function lineWidths(zoom: number): { readonly strand: number; readonly edge: number } {
  const onScreen = Math.max(0.7, 1.75 * zoom ** 0.6);
  return { strand: onScreen / zoom, edge: (onScreen * 0.75) / zoom };
}
