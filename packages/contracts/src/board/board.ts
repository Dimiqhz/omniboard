import * as z from 'zod';

export const BOARD_NAME_MAX_LENGTH = 120;

export const boardNameSchema = z.string().trim().min(1).max(BOARD_NAME_MAX_LENGTH);

export const boardSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  name: boardNameSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Board = z.infer<typeof boardSchema>;
