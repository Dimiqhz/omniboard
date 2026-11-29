import { z } from 'zod';

const errorBodySchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

/**
 * The `error.code` of an API error body. Accepts more codes than `apiErrorBodySchema` of the
 * contracts, which does not list auth codes such as `FORBIDDEN` and `INVALID_SESSION`.
 */
export function errorCodeOf(body: unknown): string {
  return errorBodySchema.parse(body).error.code;
}
