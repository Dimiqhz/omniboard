import { DomainError } from './domain-error.js';

/** A permission is granted without the view permission of its section. */
export class PermissionDependencyError extends DomainError {
  readonly code = 'PERMISSION_DEPENDENCY';
}
