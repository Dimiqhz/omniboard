import { DomainError } from './domain-error.js';

/**
 * A canvas operation would break the document: a dangling reference, a group cycle or a bad value.
 */
export class InvalidCanvasOperationError extends DomainError {
  readonly code = 'INVALID_CANVAS_OPERATION';
}
