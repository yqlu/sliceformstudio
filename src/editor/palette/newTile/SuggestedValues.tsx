import type { TypedTile } from '../../../core/typed/newTileDef.ts';
import type { Suggestion } from '../../../core/typed/suggestValues.ts';
import { Button } from '../../ui/button.tsx';
import { readSoFar } from './typedSoFar.ts';

interface SuggestedValuesProps {
  readonly suggestions: readonly Suggestion[];
  /** What they are about. */
  readonly typed: TypedTile;
  readonly onAccept: () => void;
}

/** Offers the exact numbers that rounded ones probably stand for. */
export function SuggestedValues({ suggestions, typed, onAccept }: SuggestedValuesProps) {
  const [first, ...others] = suggestions;
  if (!first) return null;
  const typedAs = ({ field, entries: [place = 0] }: Suggestion) =>
    readSoFar(typed[field]).entries[place]?.text;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control bg-accent-soft p-3">
      <div className="min-w-48 flex-1">
        <p className="font-medium">
          {suggestions.map((suggestion) => `${typedAs(suggestion)} looks like ${suggestion.text}`).join(', ')}
        </p>
        <p className="text-ink-muted">Tiles with rounded sizes won’t fit together exactly.</p>
      </div>
      <Button onClick={onAccept}>{others.length === 0 ? `Use ${first.text}` : 'Use exact values'}</Button>
    </div>
  );
}
