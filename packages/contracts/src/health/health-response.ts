import * as z from 'zod';

const dependencyStateSchema = z.enum(['up', 'down']);

export const healthResponseSchema = z.strictObject({
  status: z.enum(['ok', 'error']),
  checks: z.strictObject({
    postgres: dependencyStateSchema,
    redis: dependencyStateSchema,
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
