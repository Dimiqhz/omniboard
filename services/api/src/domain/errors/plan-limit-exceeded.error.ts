import type { BillingPlan, PlanLimitDetails } from '@omniboard/contracts';
import { DomainError } from './domain-error.js';

/** The organization's plan does not allow one more board or seat. */
export class PlanLimitExceededError extends DomainError {
  readonly code = 'PLAN_LIMIT_EXCEEDED';

  constructor(
    readonly resource: PlanLimitDetails['resource'],
    readonly limit: number,
    readonly plan: BillingPlan,
  ) {
    super(`Plan "${plan}" allows at most ${String(limit)} of ${resource}.`);
  }
}
