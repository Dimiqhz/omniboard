import { DomainError } from './domain-error.js';

/** A per-board size limit (columns or cards) is reached. */
export class LimitExceededError extends DomainError {
  readonly code = 'LIMIT_EXCEEDED';
}
