import type { Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import type { Command, CommandError } from './command.ts';

/** `newId` must return a different string each time. */
export function execute(
  _design: Design,
  _command: Command,
  _newId: () => string,
): Result<Design, CommandError> {
  throw new Error('Not implemented');
}
