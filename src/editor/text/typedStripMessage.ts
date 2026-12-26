import { assertNever } from '../../core/brand.ts';
import type { PlaceInStrips, StripInputError } from '../../core/trace/stripInput.ts';

/** What is wrong with typed strips, and where. */
export function typedStripMessage(error: StripInputError): string {
  switch (error.kind) {
    case 'blank':
      return 'Type the lengths of at least one strip.';
    case 'noList':
      return `“${error.found}” can’t be at the start. Begin with a bracket, as in [[[10, 20], [30]]].`;
    case 'endsEarly':
      return 'The text ends too early. A closing bracket is missing.';
    case 'afterEnd':
      return error.found === ']'
        ? 'There is a closing bracket too many at the end.'
        : `“${error.found}” comes after the end of the list. Check the brackets before it.`;
    case 'unexpected':
      return `${placeName(error.at)}: “${error.found}” doesn’t belong here. Put commas between the lengths.`;
    case 'commaMissing':
      return `${placeName(error.at)}: a comma is missing.`;
    case 'nothingAfterComma':
      return `${placeName(error.at)}: there is a comma, but nothing after it.`;
    case 'empty':
      return `${placeName(error.at)} has no lengths.`;
    case 'notInBrackets':
      return error.at.part === null
        ? `Strip ${error.at.strip} needs brackets of its own, and so does each of its parts, as in [[10, 20], [30]].`
        : `Strip ${error.at.strip}: each part needs brackets of its own, as in [[10, 20], [30]].`;
    case 'negative':
      return `${placeName(error.at)}: a length can’t be negative.`;
    case 'tooLarge':
      return `${placeName(error.at)}: a length is too large.`;
    default:
      return assertNever(error);
  }
}

const placeName = ({ strip, part }: PlaceInStrips): string =>
  part === null ? `Strip ${strip}` : `Strip ${strip}, part ${part}`;
