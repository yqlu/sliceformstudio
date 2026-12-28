import { onAppearance } from '../editor/drawing/appearance.ts';

// Each clip is on the page twice, for light and for dark mode, and style sheets show the one that fits.

const clips = [...document.querySelectorAll<HTMLVideoElement>('[data-clip]')];
let shown: readonly HTMLVideoElement[] = [];

function follow(): void {
  const before = shown;
  shown = clips.filter((clip) => clip.getClientRects().length > 0);
  for (const clip of shown) {
    if (before.includes(clip)) continue;
    // Not in the page itself, because browsers would load that of the other one too.
    clip.poster = clip.dataset.poster ?? '';
    const other = before.find(({ dataset }) => dataset.clip === clip.dataset.clip);
    if (other && other.currentTime > 0) takeOver(clip, other);
  }
}

/** Goes on, or stays, where the other one is. */
function takeOver(clip: HTMLVideoElement, other: HTMLVideoElement): void {
  clip.currentTime = other.currentTime;
  if (other.paused) clip.preload = 'auto';
  else play(clip);
  other.pause();
}

/** A browser may refuse, and then people can still start it. */
const play = (clip: HTMLVideoElement): void => void clip.play().catch(() => {});

follow();
onAppearance(follow);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', follow);

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const inView = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting || !(target instanceof HTMLVideoElement)) continue;
        // Only once, no matter in which mode.
        const both = clips.filter(({ dataset }) => dataset.clip === target.dataset.clip);
        for (const clip of both) inView.unobserve(clip);
        play(target);
      }
    },
    { threshold: 0.75 },
  );
  for (const clip of clips) inView.observe(clip);
}
