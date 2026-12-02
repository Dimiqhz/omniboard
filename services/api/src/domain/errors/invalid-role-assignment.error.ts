import { DomainError } from './domain-error.js';

/** A custom role was given to an admin or an owner, which are system roles. */
export class InvalidRoleAssignmentError extends DomainError {
  readonly code = 'INVALID_ROLE_ASSIGNMENT';
}
