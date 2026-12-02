import { DomainError } from './domain-error.js';

/**
 * The requested plan and seat count cannot be applied: seats are outside the plan's range or
 * nothing changes.
 */
export class InvalidPlanChangeError extends DomainError {
  readonly code = 'INVALID_PLAN_CHANGE';
}
