/**
 * The visible pieces of a strip: from one crossing where it goes under, over another strip, to the next one where it goes under.
 * Each is one or two neighbouring sections, by their position.
 */
export function visiblePieces(
  sections: number,
  { closed, startsOver }: { readonly closed: boolean; readonly startsOver: boolean },
): readonly (readonly number[])[] {
  const all = Array.from({ length: sections }, (_, i) => i);
  // Each piece is made of two sections with an over crossing between them.
  const pairUp = (rest: readonly number[]) =>
    rest.flatMap((_, i) => (i % 2 === 0 ? [rest.slice(i, i + 2)] : []));
  if (closed && startsOver) return pairUp([...all.slice(1), ...all.slice(0, 1)]);
  if (closed || startsOver) return pairUp(all);
  return [...pairUp(all.slice(0, 1)), ...pairUp(all.slice(1))];
}
