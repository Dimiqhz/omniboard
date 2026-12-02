import * as z from 'zod';

import { canvasOperationSchema } from '../canvas/canvas-operation.js';
import { MAX_SELECTION_NODES } from '../canvas/canvas-limits.js';
import { moveCardRequestSchema } from '../card/move-card-request.js';
import { sendChatMessageRequestSchema } from '../chat/send-chat-message-request.js';
import { realtimeSchemaVersionSchema } from './realtime-schema-version.js';
import { roomSchema } from './room.js';

export const CURSOR_COORDINATE_LIMIT = 1_000_000;

const cursorCoordinateSchema = z
  .number()
  .min(-CURSOR_COORDINATE_LIMIT)
  .max(CURSOR_COORDINATE_LIMIT);

export const clientIntentSchemas = {
  'room.join': z.strictObject({ v: realtimeSchemaVersionSchema, room: roomSchema }),
  'room.leave': z.strictObject({ v: realtimeSchemaVersionSchema, room: roomSchema }),
  'card.move': moveCardRequestSchema.extend({
    v: realtimeSchemaVersionSchema,
    boardId: z.uuid(),
    cardId: z.uuid(),
  }),
  'cursor.move': z.strictObject({
    v: realtimeSchemaVersionSchema,
    room: roomSchema,
    x: cursorCoordinateSchema,
    y: cursorCoordinateSchema,
  }),
  'chat.send': sendChatMessageRequestSchema.extend({
    v: realtimeSchemaVersionSchema,
    channelId: z.uuid(),
  }),
  'chat.typing': z.strictObject({ v: realtimeSchemaVersionSchema, channelId: z.uuid() }),
  'canvas.operation': z.strictObject({
    v: realtimeSchemaVersionSchema,
    canvasId: z.uuid(),
    operation: canvasOperationSchema,
  }),
  'selection.change': z.strictObject({
    v: realtimeSchemaVersionSchema,
    room: roomSchema,
    nodeIds: z.array(z.uuid()).max(MAX_SELECTION_NODES),
  }),
} as const;

export type ClientIntentName = keyof typeof clientIntentSchemas;

export type ClientIntents = {
  [Name in ClientIntentName]: z.infer<(typeof clientIntentSchemas)[Name]>;
};

export const CLIENT_INTENT_NAMES = Object.keys(clientIntentSchemas) as ClientIntentName[];
