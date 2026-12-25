import type { RecordedTrace } from './recordings.ts';

/** The colors of a recorded session, with their strips as [group, strip]. */
export type RecordedColors = readonly Omit<RecordedTrace['colors'][number], 'name'>[];

/**
 * The legacy app lists a color twice if a group was recolored to that of another one, and then also a strip of it that is
 * painted again. The last place counts.
 */
export const withoutRepetition = (colors: RecordedColors): RecordedColors =>
  [...new Set(colors.map(({ hex }) => hex))].map((hex) => {
    const all = colors.filter((color) => color.hex === hex).flatMap(({ strips }) => strips);
    const names = all.map(String);
    return { hex, strips: all.filter((strip, i) => names.lastIndexOf(String(strip)) === i) };
  });
