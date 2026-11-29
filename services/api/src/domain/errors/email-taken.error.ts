import { DomainError } from './domain-error.js';

/** An account with this email already exists. */
export class EmailTakenError extends DomainError {
  readonly code = 'EMAIL_TAKEN';
}
