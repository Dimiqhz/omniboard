import { DomainError } from './domain-error.js';

/** A board, column or card name is empty after trimming or too long. */
export class InvalidNameError extends DomainError {
  readonly code = 'INVALID_NAME';
}
