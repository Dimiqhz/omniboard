import * as z from 'zod';
import { billingPlanSchema } from './billing-plan.js';

/** Sanity cap on requested seats at the boundary; the domain checks the chosen plan's limit. */
export const BILLING_SEATS_REQUEST_MAX = 10_000;

const seatsSchema = z.number().int().min(1).max(BILLING_SEATS_REQUEST_MAX);

export const planChangeRequestSchema = z.strictObject({
  plan: billingPlanSchema,
  seats: seatsSchema,
});

export const planQuoteQuerySchema = z.strictObject({
  plan: billingPlanSchema,
  seats: z.coerce.number().int().min(1).max(BILLING_SEATS_REQUEST_MAX),
});

export type PlanChangeRequest = z.infer<typeof planChangeRequestSchema>;
export type PlanQuoteQuery = z.infer<typeof planQuoteQuerySchema>;
