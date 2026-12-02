import { InvalidCanvasOperationError } from '../errors/invalid-canvas-operation.error.js';
import { CANVAS_EDGE_LABEL_MAX_LENGTH } from './canvas-limits.js';
import { assertMaxLength } from './canvas-node.js';

export interface CanvasEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly label: string;
}

export function assertEdgeLabelIsValid(label: string): void {
  assertMaxLength(label, CANVAS_EDGE_LABEL_MAX_LENGTH, 'An edge label');
}

/** Checks an edge's own invariants; the existence of its ends is checked against the document. */
export function assertEdgeIsValid(edge: CanvasEdge): void {
  if (edge.source === edge.target) {
    throw new InvalidCanvasOperationError('An edge cannot connect a node to itself.');
  }
  assertEdgeLabelIsValid(edge.label);
}
