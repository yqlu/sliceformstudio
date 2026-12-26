const TWO_COLORS = /light-dark\(((?:[^(),]|\([^()]*\))+),(?:[^()]|\([^()]*\))+\)/g;

/**
 * The light colors once more, for browsers that don't know light-dark(). A color with two values would be none at all there.
 * Empty if the style sheet has no such colors.
 */
export function onlyLight(css: string): string {
  const colors = [...css.matchAll(/--[\w-]+:\s*light-dark\([^;}]*/g)].map(([color]) =>
    color.trim().replace(TWO_COLORS, '$1'),
  );
  const rest = colors.find((color) => color.includes('light-dark('));
  if (rest) throw new Error(`The light color can’t be read in ${rest}`);
  return colors.length === 0
    ? ''
    : `@supports not (color: light-dark(red, red)) { :root, :host { ${colors.join('; ')} } }`;
}

/** Adds them to what Tailwind makes of theme.css. */
export const lightColors = () => ({
  name: 'light-colors',
  // Like Tailwind itself, which comes first in the list.
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    const light = /\.css(\?|$)/.test(id) && onlyLight(code);
    return light ? { code: `${code}\n${light}`, map: null } : undefined;
  },
});
