import { DomainError } from './domain-error.js';

/** A project key is not 2 to 10 capital Latin letters. */
export class InvalidProjectKeyError extends DomainError {
  readonly code = 'INVALID_PROJECT_KEY';
}
