import * as z from 'zod';
import { billingPlanSchema } from './billing-plan.js';
import { planOfferSchema } from './plan-offer.js';

export const billingOverviewSchema = z.strictObject({
  /** Always `true`: payment is not connected, and plans and prices are a demo catalog. */
  isDemo: z.literal(true),
  plan: billingPlanSchema,
  seats: z.number().int().min(1),
  period: z.strictObject({ start: z.iso.datetime(), end: z.iso.datetime() }),
  usage: z.strictObject({
    members: z.number().int().min(0),
    pendingInvitations: z.number().int().min(0),
    boards: z.number().int().min(0),
  }),
  /** Current limits of the organization; `boards` is `null` when unlimited. */
  limits: z.strictObject({
    boards: z.number().int().min(1).nullable(),
    seats: z.number().int().min(1),
  }),
  catalog: z.array(planOfferSchema),
});

export type BillingOverview = z.infer<typeof billingOverviewSchema>;
