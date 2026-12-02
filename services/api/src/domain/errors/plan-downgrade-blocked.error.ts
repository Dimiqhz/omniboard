import type { BillingPlan, PlanDowngradeDetails } from '@omniboard/contracts';
import { DomainError } from './domain-error.js';

/** The organization holds more than the target plan allows; the excess must be removed first. */
export class PlanDowngradeBlockedError extends DomainError {
  readonly code = 'PLAN_DOWNGRADE_BLOCKED';

  constructor(
    readonly plan: BillingPlan,
    readonly violations: PlanDowngradeDetails['violations'],
  ) {
    super(`The organization holds more than plan "${plan}" allows.`);
  }
}
