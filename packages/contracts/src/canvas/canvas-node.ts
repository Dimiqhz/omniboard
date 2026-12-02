import * as z from 'zod';

import {
  CANVAS_COORDINATE_LIMIT,
  CANVAS_NODE_DESCRIPTION_MAX_LENGTH,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  CANVAS_NODE_SIZE_MAX,
  CANVAS_NODE_SIZE_MIN,
  CANVAS_NODE_TECHNOLOGY_MAX_LENGTH,
} from './canvas-limits.js';
import { canvasMultilineTextSchema, canvasNameSchema, canvasTextSchema } from './canvas-text.js';

export const CANVAS_NODE_KINDS = [
  'service',
  'database',
  'queue',
  'external',
  'note',
  'group',
] as const;

export const canvasNodeKindSchema = z.enum(CANVAS_NODE_KINDS);

const coordinateSchema = z.number().min(-CANVAS_COORDINATE_LIMIT).max(CANVAS_COORDINATE_LIMIT);
const dimensionSchema = z.number().min(CANVAS_NODE_SIZE_MIN).max(CANVAS_NODE_SIZE_MAX);

export const canvasPositionSchema = z.strictObject({ x: coordinateSchema, y: coordinateSchema });

export const canvasSizeSchema = z.strictObject({ width: dimensionSchema, height: dimensionSchema });

export const canvasNodeLabelSchema = canvasNameSchema(CANVAS_NODE_LABEL_MAX_LENGTH);
export const canvasNodeDescriptionSchema = canvasMultilineTextSchema(
  CANVAS_NODE_DESCRIPTION_MAX_LENGTH,
);
export const canvasNodeTechnologySchema = canvasTextSchema(CANVAS_NODE_TECHNOLOGY_MAX_LENGTH);

export const canvasNodeSchema = z
  .strictObject({
    id: z.uuid(),
    kind: canvasNodeKindSchema,
    position: canvasPositionSchema,
    size: canvasSizeSchema.nullable(),
    label: canvasNodeLabelSchema,
    description: canvasNodeDescriptionSchema,
    technology: canvasNodeTechnologySchema,
    parentId: z.uuid().nullable(),
  })
  .refine((node) => (node.kind === 'group') === (node.size !== null), {
    path: ['size'],
    error: 'size is required for a group and forbidden for any other kind',
  })
  .refine((node) => node.parentId !== node.id, {
    path: ['parentId'],
    error: 'A node cannot be its own parent',
  });

export type CanvasNodeKind = z.infer<typeof canvasNodeKindSchema>;
export type CanvasPosition = z.infer<typeof canvasPositionSchema>;
export type CanvasSize = z.infer<typeof canvasSizeSchema>;
export type CanvasNode = z.infer<typeof canvasNodeSchema>;
