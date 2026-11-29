import { DomainError } from './domain-error.js';

/**
 * Email and password do not match an account; the cause (unknown email, wrong password, no password
 * set) is never revealed.
 */
export class InvalidCredentialsError extends DomainError {
  readonly code = 'INVALID_CREDENTIALS';
}
