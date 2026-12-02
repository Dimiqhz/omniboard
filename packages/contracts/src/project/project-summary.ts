import * as z from 'zod';

import { boardNameSchema } from '../board/board.js';

export const PROJECTS_MAX = 100;
export const PROJECT_BOARDS_MAX = 50;
export const PROJECT_KEY_MAX_LENGTH = 16;
export const PROJECT_NAME_MAX_LENGTH = 120;

export const projectBoardSchema = z.strictObject({
  id: z.uuid(),
  name: boardNameSchema,
});

export const projectSummarySchema = z.strictObject({
  id: z.uuid(),
  organizationId: z.uuid(),
  key: z.string().min(1).max(PROJECT_KEY_MAX_LENGTH),
  name: z.string().min(1).max(PROJECT_NAME_MAX_LENGTH),
  boards: z.array(projectBoardSchema).max(PROJECT_BOARDS_MAX),
});

export const projectListResponseSchema = z.strictObject({
  items: z.array(projectSummarySchema).max(PROJECTS_MAX),
});

export type ProjectBoard = z.infer<typeof projectBoardSchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type ProjectListResponse = z.infer<typeof projectListResponseSchema>;
