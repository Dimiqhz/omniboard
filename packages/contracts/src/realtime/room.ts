import * as z from 'zod';

export const ROOM_KINDS = ['board', 'canvas', 'chat'] as const;

export const roomSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('board'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('canvas'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('chat'), id: z.uuid() }),
]);

export type Room = z.infer<typeof roomSchema>;
export type RoomKind = (typeof ROOM_KINDS)[number];
