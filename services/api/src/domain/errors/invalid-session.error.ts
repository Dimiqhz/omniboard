import { DomainError } from './domain-error.js';

/** A refresh token is malformed, unknown, expired or revoked, or its user no longer exists. */
export class InvalidSessionError extends DomainError {
  readonly code = 'INVALID_SESSION';
}
