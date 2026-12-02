import * as z from 'zod';

import { cardSchema } from '../card/card.js';
import { columnSchema } from '../column/column.js';
import { boardSchema } from './board.js';

export const boardViewSchema = z.strictObject({
  board: boardSchema,
  columns: z.array(columnSchema),
  cards: z.array(cardSchema),
});

export type BoardView = z.infer<typeof boardViewSchema>;
