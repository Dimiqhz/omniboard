import * as z from 'zod';

import { canvasNameFieldSchema } from './canvas-view.js';

export const createCanvasRequestSchema = z.strictObject({
  name: canvasNameFieldSchema,
});

export type CreateCanvasRequest = z.infer<typeof createCanvasRequestSchema>;
