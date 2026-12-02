import type { CanvasEdge } from './canvas-edge.js';
import type { CanvasNode } from './canvas-node.js';

/** Everything one operation changed; clients apply upserts and removals in revision order. */
export interface CanvasChangeset {
  readonly canvasId: string;
  readonly revision: number;
  readonly opId: string;
  readonly actorId: string;
  readonly upsertedNodes: readonly CanvasNode[];
  readonly upsertedEdges: readonly CanvasEdge[];
  readonly removedNodeIds: readonly string[];
  readonly removedEdgeIds: readonly string[];
}
