import type { BillingPlan, PlanLimitDetails } from '@omniboard/contracts';
import { PlanLimitExceededError } from '../errors/plan-limit-exceeded.error.js';
import { DEMO_PLAN_CATALOG } from './plan-catalog.js';

export type PlanLimitResource = PlanLimitDetails['resource'];

export interface PlanSeats {
  readonly plan: BillingPlan;
  /** Seats the organization holds; at most the seats of its plan. */
  readonly seatCount: number;
}

/** Returns `null` when the plan does not limit boards. */
export function boardLimitOf(plan: BillingPlan): number | null {
  return DEMO_PLAN_CATALOG[plan].maxBoards;
}

export function seatLimitOf({ plan, seatCount }: PlanSeats): number {
  return Math.min(seatCount, DEMO_PLAN_CATALOG[plan].maxSeats);
}

export interface PlanLimitCheck extends PlanSeats {
  readonly resource: PlanLimitResource;
  /** Current count; the check is for one more. */
  readonly used: number;
}

/** Throws `PlanLimitExceededError` if the plan does not allow one more board or seat. */
export function assertWithinPlanLimit(check: PlanLimitCheck): void {
  const limit = check.resource === 'boards' ? boardLimitOf(check.plan) : seatLimitOf(check);
  if (limit !== null && check.used >= limit) {
    throw new PlanLimitExceededError(check.resource, limit, check.plan);
  }
}
