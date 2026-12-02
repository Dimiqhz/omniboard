import { DomainError } from './domain-error.js';

/** The user is already a member of the organization. */
export class AlreadyMemberError extends DomainError {
  readonly code = 'ALREADY_MEMBER';
}
