import { DomainError } from './domain-error.js';

/** The organization already has a role with this name. */
export class RoleNameTakenError extends DomainError {
  readonly code = 'ROLE_NAME_TAKEN';
}
