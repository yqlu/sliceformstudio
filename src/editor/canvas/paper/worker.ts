import { type Lamp, PaperLight, type Rgb, type Shine } from '../../../core/paper/paperLight.ts';
import { type PaperMesh, PaperModel } from '../../../core/paper/paperModel.ts';
import type { PaperStrip } from '../../../core/paper/paperStrips.ts';

type Shining = Omit<Shine, 'lamp'>;
export type Order =
  | (Shining & {
      readonly kind: 'build';
      readonly id: number;
      readonly strips: readonly PaperStrip[];
      readonly thickness: number;
      /** px that extended ends reach beyond their last crossing */
      readonly extension: number;
      readonly lamp: Lamp;
    })
  /** The same paper in other colors, because they shine on each other, or with another height */
  | (Shining & { readonly kind: 'light'; readonly id: number })
  /** Some strips are lifted now, by their numbers, and all others have one color. None if they are all in their places. */
  | {
      readonly kind: 'lift';
      readonly lifted: Lifted | null;
      /** Its light is still there from before. */
      readonly isThere: boolean;
    }
  /** For a picture: the indirect part of the light that can be seen now. See PaperLight. */
  | { readonly kind: 'indirect' };

export interface Lifted {
  /** Names it in deliveries */
  readonly key: string;
  readonly strips: readonly number[];
  readonly others: Rgb;
  /** Those of them without paint, which have a color only while they are lifted */
  readonly unpainted: { readonly strips: readonly number[]; readonly color: Rgb };
}

/** First the paper, then the light on it, and last the light while strips are lifted. `id` is that of the order. */
export type Delivery =
  | {
      readonly kind: 'paper';
      readonly id: number;
      readonly mesh: PaperMesh;
      /** See PaperLight */
      readonly free: Float32Array<ArrayBuffer>;
    }
  | {
      readonly kind: 'light';
      readonly id: number;
      readonly light: Float32Array<ArrayBuffer>;
      readonly free: Float32Array<ArrayBuffer>;
    }
  | {
      readonly kind: 'aloft';
      readonly id: number;
      readonly key: string;
      readonly light: Float32Array<ArrayBuffer>;
    }
  | { readonly kind: 'indirect'; readonly id: number; readonly light: Float32Array<ArrayBuffer> };

let light: PaperLight | null = null;
let build: Extract<Order, { readonly kind: 'build' }> | null = null;
let shining: (Shining & { readonly id: number }) | null = null;
let lifted: Lifted | null = null;
/** What is left to do. A new order takes the place of what hasn't begun. */
const missing = { paper: false, light: false, aloft: false, indirect: false };

const send = (delivery: Delivery, buffers: readonly ArrayBuffer[]): void =>
  self.postMessage(delivery, { transfer: [...buffers] });

/** One part at a time, so that newer orders are heard in between. */
function work(): void {
  if (!build || !shining) return;
  const { lamp } = build;
  const { id, colors, table, height } = shining;
  if (missing.paper) {
    missing.paper = false;
    const model = new PaperModel(build.strips, build.thickness, build.extension);
    light = new PaperLight(model);
    light.glance(lamp, table);
    const { mesh } = model;
    const free = light.free.slice();
    const { positions, strip, along, tips, edge, indices } = mesh;
    const buffers = [positions, strip, along, tips, edge, indices, free].map(({ buffer }) => buffer);
    // Its own order, because one for other colors can have come since.
    send({ kind: 'paper', id: build.id, mesh, free }, buffers);
  } else if (light && missing.light) {
    missing.light = false;
    light.glance(lamp, table);
    light.shine({ height, lamp, colors, table });
    const [shown, free] = [light.light.slice(), light.free.slice()];
    send({ kind: 'light', id, light: shown, free }, [shown.buffer, free.buffer]);
  } else if (light && missing.aloft) {
    missing.aloft = false;
    if (!lifted) return;
    const aloft = shineAloft(light, { height, lamp, colors, table }, lifted);
    send({ kind: 'aloft', id, key: lifted.key, light: aloft }, [aloft.buffer]);
  } else if (light && missing.indirect) {
    missing.indirect = false;
    if (lifted) shineAloft(light, { height, lamp, colors, table }, lifted);
    else light.shine({ height, lamp, colors, table });
    const indirect = light.indirect.slice();
    send({ kind: 'indirect', id, light: indirect }, [indirect.buffer]);
  }
  if (missing.light || missing.aloft || missing.indirect) schedule(true);
}

function shineAloft(on: PaperLight, shine: Shine, { strips, others, unpainted }: Lifted) {
  const colors = shine.colors.map((color, i) => (unpainted.strips.includes(i) ? unpainted.color : color));
  return on.shineAloft({ ...shine, colors }, new Set(strips), others);
}

/** ms. While a slider moves, the light in the paper follows it, and that for lifted strips only comes once it rests. */
const PAUSE = 100;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(isAfterLight = false): void {
  clearTimeout(timer);
  timer = setTimeout(work, isAfterLight && !missing.light ? PAUSE : 0);
}

self.onmessage = ({ data }: MessageEvent<Order>) => {
  if (data.kind === 'indirect') missing.indirect = true;
  else if (data.kind === 'lift') {
    lifted = data.lifted;
    missing.aloft = lifted !== null && !data.isThere;
  } else {
    if (data.kind === 'build') {
      build = data;
      missing.paper = true;
      // The numbers are those of the strips before.
      lifted = null;
    }
    shining = data;
    missing.light = true;
    missing.aloft = lifted !== null;
  }
  schedule();
};
