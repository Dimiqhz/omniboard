import { DomainError } from './domain-error.js';

/** A new password is shorter or longer than the password policy allows. */
export class InvalidPasswordError extends DomainError {
  readonly code = 'INVALID_PASSWORD';
}
