import * as z from 'zod';

import { canvasRevisionSchema } from '../canvas/canvas-changeset.js';
import { CANVAS_VERSION_LABEL_MAX_LENGTH } from '../canvas/canvas-limits.js';
import { canvasNameSchema } from '../canvas/canvas-text.js';

export const canvasVersionLabelSchema = canvasNameSchema(CANVAS_VERSION_LABEL_MAX_LENGTH);

export const canvasVersionSchema = z.strictObject({
  id: z.uuid(),
  canvasId: z.uuid(),
  number: z.number().int().min(1),
  label: canvasVersionLabelSchema,
  revision: canvasRevisionSchema,
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});

export type CanvasVersion = z.infer<typeof canvasVersionSchema>;
