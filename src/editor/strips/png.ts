import type { Size } from './picture.ts';

/** Has to be revoked when nobody needs it any more. */
export const svgAddress = (svg: string): string =>
  URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));

/** Draws an SVG as a PNG of this size, in px, on this color. null if that is more than the browser can do. */
export async function pngOf(svg: string, { width, height }: Size, ground: string): Promise<Blob | null> {
  const image = new Image();
  image.src = svgAddress(svg);
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    const context = canvas.getContext('2d');
    if (!context) return null;
    // In whole px, the sides aren't quite as long as in the SVG, which leaves a part of a px free at the edge.
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
