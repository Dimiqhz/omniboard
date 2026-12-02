import * as z from 'zod';

import { canvasRevisionSchema } from './canvas-changeset.js';
import { canvasDocumentSchema } from './canvas-document.js';
import { CANVAS_NAME_MAX_LENGTH } from './canvas-limits.js';
import { canvasNameSchema } from './canvas-text.js';

export const canvasNameFieldSchema = canvasNameSchema(CANVAS_NAME_MAX_LENGTH);

export const canvasSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  name: canvasNameFieldSchema,
  revision: canvasRevisionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const canvasViewSchema = z.strictObject({
  canvas: canvasSchema,
  document: canvasDocumentSchema,
});

export type Canvas = z.infer<typeof canvasSchema>;
export type CanvasView = z.infer<typeof canvasViewSchema>;
