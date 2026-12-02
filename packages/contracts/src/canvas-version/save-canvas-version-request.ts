import * as z from 'zod';

import { canvasVersionLabelSchema } from './canvas-version.js';

export const saveCanvasVersionRequestSchema = z.strictObject({
  label: canvasVersionLabelSchema,
});

export type SaveCanvasVersionRequest = z.infer<typeof saveCanvasVersionRequestSchema>;
