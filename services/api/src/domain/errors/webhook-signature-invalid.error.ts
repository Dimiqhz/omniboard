import { DomainError } from './domain-error.js';

/** A provider webhook had a missing or wrong signature; the caller cannot tell which. */
export class WebhookSignatureInvalidError extends DomainError {
  readonly code = 'WEBHOOK_SIGNATURE_INVALID';
}
