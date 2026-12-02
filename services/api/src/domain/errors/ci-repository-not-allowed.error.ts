import { DomainError } from './domain-error.js';

/** The repository's owner is not one the server's CI tokens may read. */
export class CiRepositoryNotAllowedError extends DomainError {
  readonly code = 'CI_REPOSITORY_NOT_ALLOWED';
}
