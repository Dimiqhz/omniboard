import * as z from 'zod';

import {
  CANVAS_CURSOR_MAX_LENGTH,
  CANVAS_PAGE_DEFAULT_LIMIT,
  CANVAS_PAGE_MAX_LIMIT,
} from './canvas-limits.js';
import { canvasSchema } from './canvas-view.js';

export const canvasCursorSchema = z.string().min(1).max(CANVAS_CURSOR_MAX_LENGTH);

export const canvasPageQuerySchema = z.strictObject({
  cursor: canvasCursorSchema.optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(CANVAS_PAGE_MAX_LIMIT)
    .default(CANVAS_PAGE_DEFAULT_LIMIT),
});

export const canvasesPageSchema = z.strictObject({
  items: z.array(canvasSchema),
  nextCursor: canvasCursorSchema.nullable(),
});

export type CanvasPageQuery = z.infer<typeof canvasPageQuerySchema>;
export type CanvasesPage = z.infer<typeof canvasesPageSchema>;
