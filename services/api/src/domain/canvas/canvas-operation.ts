import type { CanvasEdge } from './canvas-edge.js';
import type { CanvasNode, CanvasNodePatch, CanvasPosition } from './canvas-node.js';

/**
 * A client's requested operation, mirroring the validated contract. `opId` identifies the intent
 * and is echoed in the changeset for confirmation.
 */
export type CanvasOperation =
  | { readonly type: 'node.create'; readonly opId: string; readonly node: CanvasNode }
  | {
      readonly type: 'node.move';
      readonly opId: string;
      readonly nodeId: string;
      readonly position: CanvasPosition;
      readonly parentId?: string | null | undefined;
    }
  | {
      readonly type: 'node.update';
      readonly opId: string;
      readonly nodeId: string;
      readonly patch: CanvasNodePatch;
    }
  | { readonly type: 'node.delete'; readonly opId: string; readonly nodeId: string }
  | { readonly type: 'edge.create'; readonly opId: string; readonly edge: CanvasEdge }
  | {
      readonly type: 'edge.update';
      readonly opId: string;
      readonly edgeId: string;
      readonly patch: { readonly label: string };
    }
  | { readonly type: 'edge.delete'; readonly opId: string; readonly edgeId: string };
