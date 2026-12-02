import { DomainError } from './domain-error.js';

/** The organization would be left without an owner. */
export class LastOwnerRequiredError extends DomainError {
  readonly code = 'LAST_OWNER_REQUIRED';
}
