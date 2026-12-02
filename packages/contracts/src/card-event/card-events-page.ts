import * as z from 'zod';

import { cardEventSchema } from './card-event.js';
import { cardHistoryCursorSchema } from './card-history-query.js';

export const cardEventsPageSchema = z.strictObject({
  items: z.array(cardEventSchema),
  nextCursor: cardHistoryCursorSchema.nullable(),
});

export type CardEventsPage = z.infer<typeof cardEventsPageSchema>;
