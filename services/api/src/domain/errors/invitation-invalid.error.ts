import { DomainError } from './domain-error.js';

/** The invitation is unknown, expired, used or not for this user. */
export class InvitationInvalidError extends DomainError {
  readonly code = 'INVITATION_INVALID';
}
