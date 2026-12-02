import * as z from 'zod';

export const CARD_EVENT_TYPES = ['created', 'updated', 'moved'] as const;

export const cardEventTypeSchema = z.enum(CARD_EVENT_TYPES);

export const cardEventSchema = z.strictObject({
  id: z.uuid(),
  cardId: z.uuid(),
  type: cardEventTypeSchema,
  fromColumnId: z.uuid().nullable(),
  toColumnId: z.uuid().nullable(),
  actorId: z.uuid().nullable(),
  changedFields: z.array(z.string()),
  occurredAt: z.iso.datetime(),
});

export type CardEvent = z.infer<typeof cardEventSchema>;
