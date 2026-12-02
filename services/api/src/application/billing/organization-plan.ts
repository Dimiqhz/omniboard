import type { BillingPlan } from '@omniboard/contracts';

/** What an organization has bought: the plan, its seats and the anchor of its monthly periods. */
export interface OrganizationPlanRecord {
  readonly plan: BillingPlan;
  readonly seatCount: number;
  readonly billingPeriodStart: Date;
}
