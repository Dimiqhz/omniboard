import * as z from 'zod';

import { CANVAS_EDGE_LABEL_MAX_LENGTH } from './canvas-limits.js';
import { canvasTextSchema } from './canvas-text.js';

export const canvasEdgeLabelSchema = canvasTextSchema(CANVAS_EDGE_LABEL_MAX_LENGTH);

export const canvasEdgeSchema = z.strictObject({
  id: z.uuid(),
  source: z.uuid(),
  target: z.uuid(),
  label: canvasEdgeLabelSchema,
});

export type CanvasEdge = z.infer<typeof canvasEdgeSchema>;
