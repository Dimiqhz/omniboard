import * as z from 'zod';
import { billingPlanSchema } from './billing-plan.js';

/** One entry of the plan catalog: price and limits of a plan. Money is in whole kopecks. */
export const planOfferSchema = z.strictObject({
  plan: billingPlanSchema,
  name: z.string().min(1),
  seatPriceKopecks: z.number().int().min(0),
  /** `null` means no limit on boards. */
  maxBoards: z.number().int().min(1).nullable(),
  maxSeats: z.number().int().min(1),
});

export type PlanOffer = z.infer<typeof planOfferSchema>;
