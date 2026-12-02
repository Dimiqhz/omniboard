import { DomainError } from './domain-error.js';

/** The organization already has a project with this key. */
export class ProjectKeyTakenError extends DomainError {
  readonly code = 'PROJECT_KEY_TAKEN';
}
