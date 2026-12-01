import { DomainError } from './domain-error.js';

/** Registration was attempted without consent to personal data processing. */
export class ConsentRequiredError extends DomainError {
  readonly code = 'CONSENT_REQUIRED';
}
