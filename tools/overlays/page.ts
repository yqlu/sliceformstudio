import type { Size } from './picture.ts';

interface Shown {
  readonly title: string;
  readonly ground: string;
  /** Addresses, or the files themselves as data: */
  readonly photo: string;
  readonly drawing: string;
  readonly lines: string;
  /** px. Of the drawing and the lines, and of the photo before it got more ground. */
  readonly size: Size;
  /** How much wider than that the photo is with its new ground at the right. 1 if it has none. */
  readonly wider: number;
  /** Where the piece is in it, in the same px. null if it goes on beyond the photo. */
  readonly piece: Box | null;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** What stays free around a piece, as a part of its size: at best, and at least if the photo fills the window then. */
const [MARGIN, LEAST_MARGIN] = [0.1, 0.03];

/**
 * How large the photo is and where it lies, in CSS. A whole piece is as large as fits into the window, and in its middle, unless
 * the photo ends there and more of it can be shown at the other side. A piece that goes on fills the window.
 */
function placed({ width, height }: Size, wider: number, piece: Box | null): string {
  const ratio = width / height;
  const { left, top, right, bottom } = piece ?? { left: 0, top: 0, right: width, bottom: height };
  const filling = `max(100vw / ${round(wider)}, 100dvh * ${round(ratio)})`;
  const fitting = (margin: number) =>
    `min(100vw / ${round(((right - left) * (1 + margin)) / width)}, 100dvh / ${round(((bottom - top) * (1 + margin)) / width)})`;
  const wide = piece ? `min(${fitting(LEAST_MARGIN)}, max(${fitting(MARGIN)}, ${filling}))` : filling;
  const [across, down] = [(left + right) / 2 / width, (top + bottom) / 2 / width];
  const inWindow = (window: string, middle: number, size: number) =>
    `clamp(min(0px, ${window} - ${round(size)} * var(--wide)), ${window} / 2 - ${round(middle)} * var(--wide), max(0px, ${window} - ${round(size)} * var(--wide)))`;
  const soft = (free: string) => `clamp(0px, ${free}, 0.08 * var(--wide))`;
  const high = round(1 / ratio);
  return `--wide: ${wide};
    --left: ${inWindow('100vw', across, wider)};
    --top: ${inWindow('100dvh', down, high)};
    --soft-left: ${soft('var(--left)')};
    --soft-right: ${soft(`100vw - var(--left) - ${round(wider)} * var(--wide)`)};
    --soft-top: ${soft('var(--top)')};
    --soft-bottom: ${soft(`100dvh - var(--top) - ${high} * var(--wide)`)};`;
}

const round = (value: number): number => Math.round(value * 10000) / 10000;

/**
 * A page that needs no other file, with a line between paper and drawing that people can move. It works like that on the home
 * page, see src/site/home/PaperAndDrawing.astro, but fills the window. Instead of the drawing, it can show the lines of the
 * design on the paper, which says best how well they fit.
 */
export const pageWith = ({
  title,
  ground,
  photo,
  drawing,
  lines,
  size,
  wider,
  piece,
}: Shown): string => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}: paper and drawing</title>
<style>
  body {
    margin: 0;
    overflow: hidden;
    background: ${ground};
  }
  .pair {
    ${placed(size, wider, piece)}
    --knob: 3rem;
    --line: calc(var(--knob) / 2 + (100% - var(--knob)) * var(--share, 0.5));
    position: relative;
    height: 100dvh;
    /* Not hidden: Firefox would scroll in there when the switch gets the focus. */
    overflow: clip;
  }
  img {
    position: absolute;
    top: var(--top);
    left: var(--left);
    width: var(--wide);
    max-width: none;
  }
  .photo {
    width: calc(${round(wider)} * var(--wide));
    /* It has a soft edge wherever the window is larger. */
    mask:
      linear-gradient(to right, transparent, black var(--soft-left), black calc(100% - var(--soft-right)), transparent) intersect,
      linear-gradient(transparent, black var(--soft-top), black calc(100% - var(--soft-bottom)), transparent);
  }
  .drawing, .lines {
    position: absolute;
    inset: 0;
    clip-path: inset(0 0 0 var(--line));
  }
  .drawing {
    background: ${ground};
  }
  .pair:has(#show-lines:checked) .drawing, .pair:has(#show-drawing:checked) .lines {
    visibility: hidden;
  }
  fieldset {
    position: absolute;
    z-index: 2;
    bottom: max(1rem, env(safe-area-inset-bottom));
    left: 50%;
    display: flex;
    margin: 0;
    border: 0;
    border-radius: 2rem;
    padding: 0.25rem;
    background: rgb(0 0 0 / 0.7);
    color: #fff;
    font: 1rem / 1 system-ui, sans-serif;
    transform: translateX(-50%);
  }
  /* Pieces reach far down in wide windows, but not into the corner. */
  @media (min-aspect-ratio: 1/1) {
    fieldset {
      right: 1rem;
      left: auto;
      transform: none;
    }
  }
  label {
    position: relative;
    display: flex;
    align-items: center;
    height: 2.5rem;
    border-radius: 2rem;
    padding: 0 1.125rem;
    cursor: pointer;
    white-space: nowrap;
  }
  label:has(:checked) {
    background: #fff;
    color: #111;
  }
  label:has(:focus-visible) {
    outline: 3px solid #6ea3ff;
    outline-offset: 2px;
  }
  [type="radio"] {
    position: absolute;
    opacity: 0;
  }
  .pair::after {
    position: absolute;
    inset: 0 auto 0 var(--line);
    width: 4px;
    margin-left: -2px;
    background: #fff;
    content: "";
    pointer-events: none;
  }
  /* The whole width is the field, and people only see its knob. */
  [type="range"] {
    position: absolute;
    z-index: 1;
    top: calc(50% - var(--knob) / 2);
    left: 0;
    width: 100%;
    height: var(--knob);
    margin: 0;
    background: none;
    appearance: none;
    cursor: ew-resize;
    touch-action: pan-y;
  }
  [type="range"]:focus-visible {
    outline: none;
  }
  /* A browser drops a whole rule if it doesn't know one of its selectors. */
  input::-webkit-slider-runnable-track {
    height: var(--knob);
    background: none;
  }
  input::-moz-range-track {
    height: var(--knob);
    background: none;
  }
${['-webkit-slider-thumb', '-moz-range-thumb'].map(knob).join('\n')}
</style>
</head>
<body>
<div class="pair">
  <img class="photo" src="${photo}" alt="${title}, made of paper">
  <div class="drawing"><img src="${drawing}" alt="A drawing of the same strips, lying flat"></div>
  <div class="lines"><img src="${lines}" alt="The lines of the design, on the upper edges of the paper"></div>
  <input type="range" min="0" max="100" step="any" value="50" aria-label="How much of the picture is only paper">
  <fieldset aria-label="At the right of the line">
    <label><input type="radio" name="view" id="show-drawing" checked>Drawing</label>
    <label><input type="radio" name="view" id="show-lines">Lines on paper</label>
  </fieldset>
</div>
<script>
  const pair = document.querySelector('.pair');
  const share = pair.querySelector('[type="range"]');
  const show = () => pair.style.setProperty('--share', share.valueAsNumber / 100);
  share.addEventListener('input', show);
  show();
  // Browsers put the knob back to where it was, some of them only now.
  addEventListener('pageshow', show);
</script>
</body>
</html>
`;

const ARROWS = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 7-5 5 5 5M15 7l5 5-5 5"/></svg>`,
);

const knob = (part: string): string => `  input::${part} {
    box-sizing: border-box;
    width: var(--knob);
    height: var(--knob);
    border: 3px solid #fff;
    border-radius: 50%;
    background: #1d5fd1 url("data:image/svg+xml,${ARROWS}") center / 1.5rem no-repeat;
    appearance: none;
  }
  input:focus-visible::${part} {
    outline: 3px solid #1d5fd1;
    outline-offset: 2px;
  }`;
