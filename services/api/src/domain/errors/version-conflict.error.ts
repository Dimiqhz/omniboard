import { DomainError } from './domain-error.js';

/** The caller worked from a stale card version. */
export class VersionConflictError extends DomainError {
  readonly code = 'VERSION_CONFLICT';
}
