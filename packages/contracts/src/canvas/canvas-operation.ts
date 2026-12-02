import * as z from 'zod';

import { canvasEdgeLabelSchema, canvasEdgeSchema } from './canvas-edge.js';
import {
  canvasNodeDescriptionSchema,
  canvasNodeKindSchema,
  canvasNodeLabelSchema,
  canvasNodeSchema,
  canvasNodeTechnologySchema,
  canvasPositionSchema,
  canvasSizeSchema,
} from './canvas-node.js';

export const CANVAS_OPERATION_TYPES = [
  'node.create',
  'node.move',
  'node.update',
  'node.delete',
  'edge.create',
  'edge.update',
  'edge.delete',
] as const;

const opId = z.uuid();

const nodePatchSchema = z
  .strictObject({
    label: canvasNodeLabelSchema,
    description: canvasNodeDescriptionSchema,
    technology: canvasNodeTechnologySchema,
    kind: canvasNodeKindSchema,
    size: canvasSizeSchema.nullable(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, {
    error: 'A patch must change at least one field',
  });

export const canvasOperationSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('node.create'), opId, node: canvasNodeSchema }),
  z.strictObject({
    type: z.literal('node.move'),
    opId,
    nodeId: z.uuid(),
    position: canvasPositionSchema,
    parentId: z.uuid().nullable().optional(),
  }),
  z.strictObject({
    type: z.literal('node.update'),
    opId,
    nodeId: z.uuid(),
    patch: nodePatchSchema,
  }),
  z.strictObject({ type: z.literal('node.delete'), opId, nodeId: z.uuid() }),
  z.strictObject({ type: z.literal('edge.create'), opId, edge: canvasEdgeSchema }),
  z.strictObject({
    type: z.literal('edge.update'),
    opId,
    edgeId: z.uuid(),
    patch: z.strictObject({ label: canvasEdgeLabelSchema }),
  }),
  z.strictObject({ type: z.literal('edge.delete'), opId, edgeId: z.uuid() }),
]);

export type CanvasOperationType = (typeof CANVAS_OPERATION_TYPES)[number];
export type CanvasOperation = z.infer<typeof canvasOperationSchema>;
