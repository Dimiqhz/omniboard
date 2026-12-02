import * as z from 'zod';
import { billingPlanSchema } from './billing-plan.js';

const kopecksSchema = z.number().int().min(0);

/**
 * Price of switching plans now: the credit for the unused rest of the old plan and the cost of the
 * rest of the new one.
 */
export const planQuoteSchema = z.strictObject({
  isDemo: z.literal(true),
  plan: billingPlanSchema,
  seats: z.number().int().min(1),
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime(),
  creditKopecks: kopecksSchema,
  newPlanCostKopecks: kopecksSchema,
  /** Amount to pay now, never negative; surplus credit is not paid out in the demo. */
  amountKopecks: kopecksSchema,
});

export type PlanQuote = z.infer<typeof planQuoteSchema>;
