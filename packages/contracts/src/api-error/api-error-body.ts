import { z } from 'zod';

export const API_ERROR_CODES = [
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'WIP_LIMIT_EXCEEDED',
  'VERSION_CONFLICT',
  'COLUMN_NOT_EMPTY',
  'INVALID_POSITION',
  'LIMIT_EXCEEDED',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const apiErrorBodySchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string(),
  }),
});

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;
