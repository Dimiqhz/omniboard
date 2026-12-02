import { DomainError } from './domain-error.js';

/** The role is still assigned to members. */
export class RoleInUseError extends DomainError {
  readonly code = 'ROLE_IN_USE';
}
