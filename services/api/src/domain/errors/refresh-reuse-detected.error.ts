import { DomainError } from './domain-error.js';

/**
 * An already rotated refresh token was presented outside the grace window; its whole family is
 * revoked.
 */
export class RefreshReuseDetectedError extends DomainError {
  readonly code = 'REFRESH_REUSE_DETECTED';
}
