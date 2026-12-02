import * as z from 'zod';

import { canvasEdgeSchema } from './canvas-edge.js';
import { MAX_CANVAS_EDGES, MAX_CANVAS_NODES } from './canvas-limits.js';
import { canvasNodeSchema } from './canvas-node.js';

export const canvasRevisionSchema = z.number().int().min(0);

export const canvasChangesetSchema = z.strictObject({
  canvasId: z.uuid(),
  revision: canvasRevisionSchema.min(1),
  opId: z.uuid(),
  actorId: z.uuid(),
  upsertedNodes: z.array(canvasNodeSchema).max(MAX_CANVAS_NODES),
  upsertedEdges: z.array(canvasEdgeSchema).max(MAX_CANVAS_EDGES),
  removedNodeIds: z.array(z.uuid()).max(MAX_CANVAS_NODES),
  removedEdgeIds: z.array(z.uuid()).max(MAX_CANVAS_EDGES),
});

export type CanvasChangeset = z.infer<typeof canvasChangesetSchema>;
