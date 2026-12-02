import * as z from 'zod';

import { canvasChangesetSchema } from '../canvas/canvas-changeset.js';
import { canvasDocumentSchema } from '../canvas/canvas-document.js';
import { MAX_SELECTION_NODES } from '../canvas/canvas-limits.js';
import { displayNameSchema } from '../auth/current-user.js';
import { cardSchema } from '../card/card.js';
import { chatMessageSchema } from '../chat/chat-message.js';
import { chatSeqSchema } from '../chat/chat-seq.js';
import { realtimeSchemaVersionSchema } from './realtime-schema-version.js';
import { roomSchema } from './room.js';

export const CURSOR_TTL_MS = 5000;

const SESSION_CLOSED_CODES = ['unauthorized', 'forbidden'] as const;

const v = realtimeSchemaVersionSchema;
const connectionIdSchema = z.string().min(1).max(64);

export const presenceParticipantSchema = z.strictObject({
  connectionId: connectionIdSchema,
  userId: z.uuid(),
  displayName: displayNameSchema,
});

export const serverEventSchemas = {
  'card.moved': z.strictObject({ v, boardId: z.uuid(), card: cardSchema }),
  'card.created': z.strictObject({ v, boardId: z.uuid(), cardId: z.uuid() }),
  'card.updated': z.strictObject({ v, boardId: z.uuid(), cardId: z.uuid() }),
  'card.deleted': z.strictObject({ v, boardId: z.uuid(), cardId: z.uuid() }),
  'column.created': z.strictObject({ v, boardId: z.uuid(), columnId: z.uuid() }),
  'column.updated': z.strictObject({ v, boardId: z.uuid(), columnId: z.uuid() }),
  'column.deleted': z.strictObject({ v, boardId: z.uuid(), columnId: z.uuid() }),
  'board.renamed': z.strictObject({ v, boardId: z.uuid() }),
  'board.deleted': z.strictObject({ v, boardId: z.uuid() }),
  'presence.snapshot': z.strictObject({
    v,
    room: roomSchema,
    participants: z.array(presenceParticipantSchema),
  }),
  'presence.joined': z.strictObject({
    v,
    room: roomSchema,
    participant: presenceParticipantSchema,
  }),
  'presence.left': z.strictObject({ v, room: roomSchema, connectionId: connectionIdSchema }),
  'session.closed': z.strictObject({ v, code: z.enum(SESSION_CLOSED_CODES) }),
  'cursor.moved': z.strictObject({
    v,
    room: roomSchema,
    connectionId: connectionIdSchema,
    x: z.number(),
    y: z.number(),
    cursorTtlMs: z.number().int().min(1),
  }),
  'chat.message': z.strictObject({ v, channelId: z.uuid(), message: chatMessageSchema }),
  'chat.activity': z.strictObject({
    v,
    channelId: z.uuid(),
    seq: chatSeqSchema,
    isMention: z.boolean(),
  }),
  'chat.typing': z.strictObject({
    v,
    channelId: z.uuid(),
    userId: z.uuid(),
    displayName: displayNameSchema,
  }),
  'canvas.changed': z.strictObject({ v, changeset: canvasChangesetSchema }),
  'canvas.reset': z.strictObject({
    v,
    canvasId: z.uuid(),
    revision: z.number().int().min(1),
    document: canvasDocumentSchema,
  }),
  'selection.changed': z.strictObject({
    v,
    room: roomSchema,
    connectionId: connectionIdSchema,
    nodeIds: z.array(z.uuid()).max(MAX_SELECTION_NODES),
  }),
} as const;

export type ServerEventName = keyof typeof serverEventSchemas;

export type ServerEvents = {
  [Name in ServerEventName]: z.infer<(typeof serverEventSchemas)[Name]>;
};

export type PresenceParticipant = z.infer<typeof presenceParticipantSchema>;

export const SERVER_EVENT_NAMES = Object.keys(serverEventSchemas) as ServerEventName[];
