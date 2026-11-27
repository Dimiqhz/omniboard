import { DomainError } from './domain-error.js';

export class InvalidPositionError extends DomainError {
  readonly code = 'INVALID_POSITION';
}
