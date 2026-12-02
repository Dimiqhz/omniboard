import { DomainError } from '../../domain/errors/domain-error.js';

/**
 * A stored canvas or version document does not match the contract. It is logged by class and
 * answered as an internal error, never served partially parsed.
 */
export class CorruptCanvasDocumentError extends DomainError {
  readonly code = 'CORRUPT_CANVAS_DOCUMENT';
}
