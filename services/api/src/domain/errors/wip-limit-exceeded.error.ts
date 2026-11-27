import { DomainError } from './domain-error.js';

/** The target column already holds as many cards as its WIP limit allows. */
export class WipLimitExceededError extends DomainError {
  readonly code = 'WIP_LIMIT_EXCEEDED';
}
