import { billingPeriodAt, type BillingPeriod } from '../../domain/billing/billing-period.js';
import { resolvePlanChange } from '../../domain/billing/plan-change.js';
import {
  quotePlanChange,
  type PlanChangeQuote,
  type Subscription,
} from '../../domain/billing/plan-quote.js';
import type { BillingState } from './billing-directory.port.js';

export interface PlanChangeProposal {
  readonly next: Subscription;
  readonly period: BillingPeriod;
  readonly quote: PlanChangeQuote;
}

/** The subscription the request would lead to at `now` and the price of switching to it. */
export function proposePlanChange(
  state: BillingState,
  requested: Subscription,
  now: Date,
): PlanChangeProposal {
  const current: Subscription = { plan: state.plan, seats: state.seatCount };
  const next = resolvePlanChange({ current, requested, usage: state.usage });
  const period = billingPeriodAt(state.billingPeriodStart, now);
  return { next, period, quote: quotePlanChange({ current, next, period, now }) };
}
