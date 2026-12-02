import { DomainError } from './domain-error.js';

/**
 * The CI provider gave no usable answer (timeout, refusal, redirect, oversized or malformed body).
 * The message names only the provider and never includes its text or the token.
 */
export class CiProviderUnavailableError extends DomainError {
  readonly code = 'CI_PROVIDER_UNAVAILABLE';
}
