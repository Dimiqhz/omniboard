import { DomainError } from './domain-error.js';

/** The addressed board, column or card does not exist in the addressed scope. */
export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
}
