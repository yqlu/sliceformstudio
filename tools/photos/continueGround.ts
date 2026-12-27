import sharp, { type Sharp } from 'sharp';

/** In widths of the photo: how much is added at its right, and how much of the new ground lies over the end of the photo. */
const ADDED = 0.24;
const OVERLAP = 0.085;
/** Where the photo gets as bright as the new ground, before that begins. Photos are darker at their edges. */
const EVEN = 0.08;

interface Pixels {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

/**
 * Gives a photo more ground at its right, made of the ground that it has there. `from` is where that begins, from 0 to 1.
 *
 * A mirrored ground would fit without a seam, but people see at once that it is mirrored, like an ink blot. So it is turned by
 * half, which puts other creases next to each other, and fades in over the end of the photo.
 */
export async function continueGround(photo: Sharp, from: number): Promise<Sharp> {
  const old = await pixels(photo.removeAlpha());
  const { width, height } = old;
  const [overlap, across] = [Math.round(OVERLAP * width), Math.round((1 + ADDED) * width)];
  const start = width - overlap;
  const ground = await turned(old, Math.round(from * width), across - start);

  const evenFrom = start - Math.round(EVEN * width);
  const [oldLight, newLight] = [lightOfColumns(old), lightOfColumns(ground)];
  const light = oldLight[evenFrom] ?? 0;
  const data = Buffer.alloc(across * height * 3);
  for (let x = 0; x < across; x++) {
    const share = x < start ? 0 : x < width ? ease((x - start) / overlap) : 1;
    const even = ease((x - evenFrom) / (start - evenFrom));
    const oldGain = 1 + even * (light / (oldLight[x] ?? light) - 1);
    const newGain = light / (newLight[x - start] ?? light);
    // The mean of two grounds would have weaker creases than each of them.
    const contrast = 1 / Math.hypot(1 - share, share);
    for (let y = 0; y < height; y++) {
      for (let channel = 0; channel < 3; channel++) {
        const before = share < 1 ? (old.data[(y * width + x) * 3 + channel] ?? 0) * oldGain : 0;
        const after =
          share > 0 ? (ground.data[(y * ground.width + x - start) * 3 + channel] ?? 0) * newGain : 0;
        const mixed = light + ((before - light) * (1 - share) + (after - light) * share) * contrast;
        const isMixed = share > 0 && share < 1;
        data[(y * across + x) * 3 + channel] = Math.min(255, Math.max(0, isMixed ? mixed : before + after));
      }
    }
  }
  return asSharp({ data, width: across, height });
}

const ease = (share: number): number => {
  const part = Math.min(1, Math.max(0, share));
  return part * part * (3 - 2 * part);
};

const asSharp = ({ data, width, height }: Pixels): Sharp =>
  sharp(data, { raw: { width, height, channels: 3 } });

async function pixels(picture: Sharp): Promise<Pixels> {
  const { data, info } = await picture.raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** The part of a photo from `left` on, turned by half, and as wide as it has to be. */
async function turned(photo: Pixels, left: number, width: number): Promise<Pixels> {
  const part = { left, top: 0, width: photo.width - left, height: photo.height };
  // sharp does each of these only once in a row, and not always in the order that they are written in.
  const half = await pixels(asSharp(photo).extract(part).flip().flop());
  return pixels(asSharp(half).resize({ width, height: photo.height, fit: 'cover' }));
}

/** How bright each column is, from 0 to 255, without what is only in a few of them. */
function lightOfColumns({ data, width, height }: Pixels): readonly number[] {
  const columns = Array.from({ length: width }, (_, x) => {
    let sum = 0;
    for (let y = 0; y < height; y++) {
      for (let channel = 0; channel < 3; channel++) sum += data[(y * width + x) * 3 + channel] ?? 0;
    }
    return sum / (3 * height);
  });
  const reach = Math.round(width / 50);
  return columns.map((_, x) => {
    const near = columns.slice(Math.max(0, x - reach), x + reach + 1);
    return near.reduce((sum, value) => sum + value, 0) / near.length;
  });
}
