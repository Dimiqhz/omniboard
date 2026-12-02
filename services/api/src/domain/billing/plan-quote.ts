import type { BillingPlan } from '@omniboard/contracts';
import type { BillingPeriod } from './billing-period.js';
import { DEMO_PLAN_CATALOG } from './plan-catalog.js';

export interface Subscription {
  readonly plan: BillingPlan;
  readonly seats: number;
}

export interface PlanChangeQuoteInput {
  readonly current: Subscription;
  readonly next: Subscription;
  readonly period: BillingPeriod;
  readonly now: Date;
}

export interface PlanChangeQuote {
  /** Credit for the unused rest of the current plan. */
  readonly creditKopecks: number;
  /** Cost of the rest of the period on the new plan. */
  readonly newPlanCostKopecks: number;
  /**
   * `newPlanCostKopecks - creditKopecks`, not below zero; a surplus is not paid out in the demo.
   */
  readonly amountKopecks: number;
}

const TWO = 2n;

/**
 * Computes `amount × remaining / period` rounded half up to a whole kopeck, using `BigInt` because
 * the product exceeds 2^53.
 */
function prorate(amountKopecks: number, remainingMs: number, periodMs: number): number {
  const denominator = BigInt(periodMs);
  const numerator = BigInt(amountKopecks) * BigInt(remainingMs);
  return Number((numerator * TWO + denominator) / (denominator * TWO));
}

function periodCostKopecks({ plan, seats }: Subscription): number {
  return DEMO_PLAN_CATALOG[plan].seatPriceKopecks * seats;
}

/**
 * Prorates a plan change at `now` over the rest of the period: credit for the current plan and cost
 * of the new one, each rounded half up to a kopeck. `now` outside the period is clamped to it.
 */
export function quotePlanChange(input: PlanChangeQuoteInput): PlanChangeQuote {
  const { current, next, period, now } = input;
  const periodMs = period.end.getTime() - period.start.getTime();
  const remainingMs = Math.min(periodMs, Math.max(0, period.end.getTime() - now.getTime()));
  const creditKopecks = prorate(periodCostKopecks(current), remainingMs, periodMs);
  const newPlanCostKopecks = prorate(periodCostKopecks(next), remainingMs, periodMs);
  return {
    creditKopecks,
    newPlanCostKopecks,
    amountKopecks: Math.max(0, newPlanCostKopecks - creditKopecks),
  };
}
