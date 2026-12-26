import { type PhotoName, photo } from '../photos.ts';
import { picture } from '../pictures.ts';
import { type Design, type Part, photoPart } from './designs.ts';

/** The large picture of a design, and what is in it. */
export interface Sheet {
  readonly src: string;
  readonly srcset?: string | undefined;
  /** px */
  readonly width: number;
  readonly height: number;
  readonly parts: readonly (Part & { readonly alt: string; readonly isPhoto?: true })[];
  /** What it needs where there is more width than height, and where there is less. */
  readonly wide: Layout;
  readonly tall: Layout;
}

interface Layout {
  /** Width by height. */
  readonly ratio: number;
  /** px. It never gets larger than it is. */
  readonly most: number;
}

/** Stops the build if there is no such photo. */
export const thumbnail = ({ file }: Design) => `gallery-thumbs/${file}` as PhotoName;

export function sheetOf(design: Design): Sheet {
  if (design.diagrams === undefined) return photoAlone(design);
  return design.diagrams === 'lost' ? drawingsAlone(design) : withDiagrams(design, design.diagrams);
}

function photoAlone({ file, shows }: Design): Sheet {
  const files = photo(`gallery/${file}` as PhotoName);
  const { width, height } = files;
  const layout = { ratio: width / height, most: width };
  return {
    ...files,
    parts: [{ left: 0, top: 0, width, height, alt: shows, isPhoto: true }],
    wide: layout,
    tall: layout,
  };
}

/** The photo, and to the right of it the tiles above the strips. On a tall screen, both are below the photo. */
function withDiagrams({ file, title, shows }: Design, photoEnds: number): Sheet {
  const files = photo(`gallery-diagrams/${file}` as PhotoName);
  const left = photoEnds + 4;
  const drawing = { left, width: files.width - left, height: Math.floor(files.height / 2) };
  const main = photoPart(photoEnds);
  const width = main.width + drawing.width;
  return {
    ...files,
    parts: [
      { ...main, alt: shows, isPhoto: true },
      { ...drawing, top: 0, alt: tilesOf(title) },
      { ...drawing, top: drawing.height, alt: stripsOf(title) },
    ],
    wide: { ratio: width / (2 * drawing.height), most: width },
    tall: {
      ratio: 1 / (main.height / main.width + drawing.height / drawing.width / 2),
      most: main.width,
    },
  };
}

/** The tiles next to the strips, or on a tall screen above them. */
function drawingsAlone({ file, title }: Design): Sheet {
  const { src, width, height } = picture(`gallery/${file}`);
  const half = { top: 0, width: width / 2, height };
  // Pictures of the app are twice as large as they were on the screen.
  const [wide, tall] = [width / height, half.width / (2 * height)];
  return {
    src,
    width,
    height,
    parts: [
      { ...half, left: 0, alt: tilesOf(title) },
      { ...half, left: half.width, alt: stripsOf(title) },
    ],
    wide: { ratio: wide, most: width / 2 },
    tall: { ratio: tall, most: width / 4 },
  };
}

const tilesOf = (title: string) => `The tiles of ${title}, with the lines on them`;
const stripsOf = (title: string) => `The strips of ${title}, which go over and under each other`;
