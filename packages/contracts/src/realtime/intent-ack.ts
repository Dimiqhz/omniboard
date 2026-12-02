import * as z from 'zod';

export const REALTIME_ERROR_CODES = [
  'unauthorized',
  'forbidden',
  'invalid_payload',
  'room_unavailable',
  'not_found',
  'conflict',
  'limit_exceeded',
  'rate_limited',
] as const;

export const REALTIME_ERROR_MESSAGE_MAX_LENGTH = 200;

export const realtimeErrorCodeSchema = z.enum(REALTIME_ERROR_CODES);

export const intentAckSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data: z.unknown().optional() }),
  z.strictObject({
    ok: z.literal(false),
    error: z.strictObject({
      code: realtimeErrorCodeSchema,
      message: z.string().min(1).max(REALTIME_ERROR_MESSAGE_MAX_LENGTH),
    }),
  }),
]);

export type RealtimeErrorCode = z.infer<typeof realtimeErrorCodeSchema>;
export type IntentAck = z.infer<typeof intentAckSchema>;
