import { DomainError } from './domain-error.js';

/** An email address is malformed or too long. */
export class InvalidEmailError extends DomainError {
  readonly code = 'INVALID_EMAIL';
}
