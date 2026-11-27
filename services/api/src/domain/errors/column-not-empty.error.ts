import { DomainError } from './domain-error.js';

/** A column that still holds cards cannot be deleted. */
export class ColumnNotEmptyError extends DomainError {
  readonly code = 'COLUMN_NOT_EMPTY';
}
