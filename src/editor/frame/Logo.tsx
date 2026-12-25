/** An eight-pointed star of two squares, as strips that go over and under each other. */
export const Logo = () => (
  <svg viewBox="0 0 20 20" className="size-5 fill-none stroke-accent" strokeWidth={1.75} aria-hidden>
    <rect x="4" y="4" width="12" height="12" />
    <rect x="4" y="4" width="12" height="12" transform="rotate(45 10 10)" />
  </svg>
);
