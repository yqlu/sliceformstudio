import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import type { Table } from './table.ts';

export interface TablePictures {
  readonly picture: Texture;
  readonly bumps: Texture;
}

/** `anisotropy` keeps them sharp where someone sees the table from the side. */
export async function loadTable(
  { picture, bumps }: Table,
  anisotropy: number,
  signal: AbortSignal,
): Promise<TablePictures> {
  const load = async (address: string, colorSpace: string) => {
    const file = await fetch(address, { signal });
    if (!file.ok) throw new Error(`${address}: ${file.status}`);
    // Unlike an image, it is unpacked beside the page. Bumps aren't colors, so the browser may not change them.
    const px = await createImageBitmap(await file.blob(), {
      ...{ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
    });
    const texture = new Texture(px);
    texture.flipY = false;
    texture.colorSpace = colorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
    return texture;
  };
  const [color, ways] = await Promise.all([
    load(picture, SRGBColorSpace),
    bumps ? load(bumps, NoColorSpace) : flat(),
  ]);
  return { picture: color, bumps: ways };
}

function flat(): Texture {
  const texture = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}
