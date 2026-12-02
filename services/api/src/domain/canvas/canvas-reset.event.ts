import type { CanvasEdge } from './canvas-edge.js';
import type { CanvasNode } from './canvas-node.js';

/**
 * The whole document was replaced by a version restore; clients drop local state and take this one.
 */
export class CanvasResetEvent {
  constructor(
    readonly canvasId: string,
    readonly revision: number,
    readonly nodes: readonly CanvasNode[],
    readonly edges: readonly CanvasEdge[],
  ) {}
}
