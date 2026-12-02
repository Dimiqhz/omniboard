import * as z from 'zod';

import { canvasEdgeSchema } from './canvas-edge.js';
import { MAX_CANVAS_EDGES, MAX_CANVAS_NODES } from './canvas-limits.js';
import { canvasNodeSchema } from './canvas-node.js';

export const canvasDocumentSchema = z.strictObject({
  nodes: z.array(canvasNodeSchema).max(MAX_CANVAS_NODES),
  edges: z.array(canvasEdgeSchema).max(MAX_CANVAS_EDGES),
});

export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;
