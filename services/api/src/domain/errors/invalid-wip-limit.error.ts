import { DomainError } from './domain-error.js';

/** A WIP limit is neither `null` nor an integer within the allowed range. */
export class InvalidWipLimitError extends DomainError {
  readonly code = 'INVALID_WIP_LIMIT';
}
