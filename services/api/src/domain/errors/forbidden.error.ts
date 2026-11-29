import { DomainError } from './domain-error.js';

/**
 * The principal may not perform the action; also raised for a nonexistent resource, so that
 * existence is not revealed.
 */
export class ForbiddenError extends DomainError {
  readonly code = 'FORBIDDEN';
}
