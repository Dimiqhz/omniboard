import * as z from 'zod';

import { canvasCursorSchema } from '../canvas/canvases-page.js';
import { canvasVersionSchema } from './canvas-version.js';

export const canvasVersionsPageSchema = z.strictObject({
  items: z.array(canvasVersionSchema),
  nextCursor: canvasCursorSchema.nullable(),
});

export type CanvasVersionsPage = z.infer<typeof canvasVersionsPageSchema>;
