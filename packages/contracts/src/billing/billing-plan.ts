import * as z from 'zod';

export const BILLING_PLANS = ['free', 'team', 'business'] as const;

export const billingPlanSchema = z.enum(BILLING_PLANS);

export type BillingPlan = z.infer<typeof billingPlanSchema>;
